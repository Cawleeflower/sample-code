// ============================================================
// GLOBAL STATE - Everything is global, nothing is encapsulated
// ============================================================
var tasks = [];
var events = [];
var currentMonth = new Date().getMonth();
var currentYear = new Date().getFullYear();
var selectedTasks = [];
var notificationCount = 0;
var taskIdCounter = 0;
var eventIdCounter = 0;
var currentTab = 'todo';
var editingTaskId = null;
var editingEventId = null;
var undoStack = [];
var redoStack = [];
var clipboardTasks = [];
var draggedTaskId = null;
var autoSaveInterval = null;
var searchDebounceTimer = null;
var lastRenderTime = 0;
var totalRenderCount = 0;
var calendarDeleteMode = false;
var calendarDeleteSelectedIds = [];
var _tempDeleteBuffer = [];
var _deleteAnimationTimer = null;

// BUG: This loads on every page load and parses JSON even if empty
// Also no try-catch so corrupt localStorage will crash the app
function loadData() {
    var savedTasks = localStorage.getItem('tasks');
    var savedEvents = localStorage.getItem('events');
    if (savedTasks) {
        tasks = JSON.parse(savedTasks);
    }
    if (savedEvents) {
        events = JSON.parse(savedEvents);
    }
    // BUG: taskIdCounter doesn't account for loaded tasks, can cause ID collisions
    taskIdCounter = tasks.length;
    eventIdCounter = events.length;
}

// BAD: Called after every tiny change - writes entire state to localStorage
function saveData() {
    localStorage.setItem('tasks', JSON.stringify(tasks));
    localStorage.setItem('events', JSON.stringify(events));
    // BAD: Also save a backup copy every time (redundant)
    localStorage.setItem('tasks_backup', JSON.stringify(tasks));
    localStorage.setItem('events_backup', JSON.stringify(events));
    // BAD: Save timestamp too
    localStorage.setItem('lastSave', new Date().toString());
    localStorage.setItem('taskCount', tasks.length);
    localStorage.setItem('eventCount', events.length);
}

// ============================================================
// TAB SWITCHING
// ============================================================
function switchTab(tab) {
    currentTab = tab;
    // BAD: Manual DOM manipulation instead of using classes properly
    document.getElementById('todo-section').style.display = 'none';
    document.getElementById('calendar-section').style.display = 'none';
    document.getElementById('events-section').style.display = 'none';
    document.getElementById('tab-todo').classList.remove('active');
    document.getElementById('tab-calendar').classList.remove('active');
    document.getElementById('tab-events').classList.remove('active');

    if (tab == 'todo') {
        document.getElementById('todo-section').style.display = 'block';
        document.getElementById('tab-todo').classList.add('active');
        renderTasks();
    }
    if (tab == 'calendar') {
        document.getElementById('calendar-section').style.display = 'block';
        document.getElementById('tab-calendar').classList.add('active');
        renderCalendar();
    }
    if (tab == 'events') {
        document.getElementById('events-section').style.display = 'block';
        document.getElementById('tab-events').classList.add('active');
        renderEvents();
    }
}

// ============================================================
// TASK FUNCTIONS
// ============================================================

// BAD: Massive function doing too many things
function addTask() {
    var input = document.getElementById('task-input');
    var priority = document.getElementById('task-priority');
    var category = document.getElementById('task-category');
    var dueDate = document.getElementById('task-due-date');

    var taskText = input.value;

    // BAD: Trimming after checking length would be better
    if (taskText == '' || taskText == null || taskText == undefined) {
        showNotification('Please enter a task!', 'error');
        return;
    }

    // BAD: Checking for duplicate by looping through all tasks with nested string operations
    for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].text.toLowerCase().trim() == taskText.toLowerCase().trim()) {
            // BUG: Only checks exact match, "Buy milk" and "Buy milk " would be considered different
            // Also doesn't account for completed tasks
            showNotification('Task already exists!', 'warning');
            return;
        }
    }

    var task = {
        id: taskIdCounter++,
        text: taskText,
        completed: false,
        priority: priority.value,
        category: category.value,
        dueDate: dueDate.value,
        createdAt: new Date().toString(), // BAD: toString() instead of toISOString()
        completedAt: null,
        notes: '',
        subtasks: [],
        tags: [],
        selected: false,
        // BUG: Storing DOM color reference that may change
        color: document.getElementById('task-priority').value == 'high' ? 'red' : document.getElementById('task-priority').value == 'medium' ? 'orange' : 'green'
    };

    tasks.push(task);

    // BAD: Save after every single add
    saveData();

    // BAD: Clear inputs manually one by one
    input.value = '';
    // BUG: Doesn't reset priority, category, or date - they keep last value

    // BAD: Full re-render instead of just appending
    renderTasks();

    // BAD: Also re-render calendar even though we're on todo tab
    renderCalendar();

    showNotification('Task added successfully!', 'success');

    // BAD: Unnecessary logging
    console.log('Task added: ' + task.text);
    console.log('Total tasks: ' + tasks.length);
    console.log('Task object: ' + JSON.stringify(task));
}

function removeTask(id) {
    // BAD PERFORMANCE: Loop through all tasks to find index, then splice
    var index = -1;
    for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].id == id) {
            index = i;
        }
        // BUG: Doesn't break after finding - always iterates through all tasks
    }

    if (index > -1) {
        // BAD: Save to undo stack by copying entire tasks array
        undoStack.push(JSON.parse(JSON.stringify(tasks)));

        tasks.splice(index, 1);
        saveData();
        renderTasks();
        renderCalendar();
        showNotification('Task removed!', 'success');
    } else {
        showNotification('Task not found!', 'error');
    }

    console.log('Task removed, id: ' + id);
}

function toggleTask(id) {
    // BAD: Same loop pattern duplicated from removeTask
    for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].id == id) {
            tasks[i].completed = !tasks[i].completed;
            if (tasks[i].completed) {
                tasks[i].completedAt = new Date().toString();
            } else {
                tasks[i].completedAt = null;
            }
        }
        // BUG: Doesn't break - modifies and then keeps checking
    }

    saveData();
    renderTasks();
    renderCalendar();

    console.log('Task toggled, id: ' + id);
}

function editTask(id) {
    // BAD: Same loop pattern duplicated AGAIN
    var task = null;
    for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].id == id) {
            task = tasks[i];
        }
    }

    if (task == null) {
        showNotification('Task not found!', 'error');
        return;
    }

    // BAD: Using prompt() for editing - terrible UX
    var newText = prompt('Edit task:', task.text);
    if (newText != null && newText != '') {
        // BAD: Same duplicate check copied from addTask
        for (var i = 0; i < tasks.length; i++) {
            if (tasks[i].text.toLowerCase().trim() == newText.toLowerCase().trim() && tasks[i].id != id) {
                showNotification('Task already exists!', 'warning');
                return;
            }
        }

        task.text = newText;

        var newPriority = prompt('Edit priority (low/medium/high):', task.priority);
        if (newPriority != null && (newPriority == 'low' || newPriority == 'medium' || newPriority == 'high')) {
            task.priority = newPriority;
        }

        var newCategory = prompt('Edit category (work/personal/shopping/health):', task.category);
        if (newCategory != null && (newCategory == 'work' || newCategory == 'personal' || newCategory == 'shopping' || newCategory == 'health')) {
            task.category = newCategory;
        }

        var newDueDate = prompt('Edit due date (YYYY-MM-DD):', task.dueDate);
        if (newDueDate != null) {
            // BUG: No validation of date format at all
            task.dueDate = newDueDate;
        }

        saveData();
        renderTasks();
        renderCalendar();
        showNotification('Task updated!', 'success');
    }
}

// BAD: Extremely long render function
function renderTasks() {
    var container = document.getElementById('task-list');
    container.innerHTML = ''; // BAD: Destroys and recreates all DOM elements every time

    var filterStatus = document.getElementById('filter-status').value;
    var filterPriority = document.getElementById('filter-priority').value;
    var filterCategory = document.getElementById('filter-category').value;
    var searchText = document.getElementById('search-input').value;
    var sortBy = document.getElementById('sort-by').value;

    // BAD: Create a full copy of tasks array just to filter/sort
    var filteredTasks = JSON.parse(JSON.stringify(tasks));

    // BAD: Multiple passes over the array instead of one
    // Pass 1: Filter by status
    var statusFiltered = [];
    for (var i = 0; i < filteredTasks.length; i++) {
        if (filterStatus == 'all') {
            statusFiltered.push(filteredTasks[i]);
        } else if (filterStatus == 'active' && filteredTasks[i].completed == false) {
            statusFiltered.push(filteredTasks[i]);
        } else if (filterStatus == 'completed' && filteredTasks[i].completed == true) {
            statusFiltered.push(filteredTasks[i]);
        }
    }

    // Pass 2: Filter by priority
    var priorityFiltered = [];
    for (var i = 0; i < statusFiltered.length; i++) {
        if (filterPriority == 'all') {
            priorityFiltered.push(statusFiltered[i]);
        } else if (statusFiltered[i].priority == filterPriority) {
            priorityFiltered.push(statusFiltered[i]);
        }
    }

    // Pass 3: Filter by category
    var categoryFiltered = [];
    for (var i = 0; i < priorityFiltered.length; i++) {
        if (filterCategory == 'all') {
            categoryFiltered.push(priorityFiltered[i]);
        } else if (priorityFiltered[i].category == filterCategory) {
            categoryFiltered.push(priorityFiltered[i]);
        }
    }

    // Pass 4: Filter by search text
    var searchFiltered = [];
    for (var i = 0; i < categoryFiltered.length; i++) {
        if (searchText == '' || searchText == null) {
            searchFiltered.push(categoryFiltered[i]);
        } else {
            // BAD: toLowerCase called repeatedly in loop
            if (categoryFiltered[i].text.toLowerCase().indexOf(searchText.toLowerCase()) > -1) {
                searchFiltered.push(categoryFiltered[i]);
            }
        }
    }

    // BAD: Inefficient bubble sort
    for (var i = 0; i < searchFiltered.length; i++) {
        for (var j = 0; j < searchFiltered.length - 1; j++) {
            var swap = false;
            if (sortBy == 'name') {
                if (searchFiltered[j].text.toLowerCase() > searchFiltered[j + 1].text.toLowerCase()) {
                    swap = true;
                }
            } else if (sortBy == 'priority') {
                var priorityOrder = { 'high': 3, 'medium': 2, 'low': 1 };
                // BAD: Creating this object on every comparison
                if (priorityOrder[searchFiltered[j].priority] < priorityOrder[searchFiltered[j + 1].priority]) {
                    swap = true;
                }
            } else if (sortBy == 'date') {
                // BUG: String comparison of dates - "2024-9-1" sorts after "2024-10-1"
                if (searchFiltered[j].dueDate > searchFiltered[j + 1].dueDate) {
                    swap = true;
                }
            }
            if (swap) {
                var temp = searchFiltered[j];
                searchFiltered[j] = searchFiltered[j + 1];
                searchFiltered[j + 1] = temp;
            }
        }
    }

    // Update stats - BAD: Recounting from scratch every render
    var totalCount = 0;
    var completedCount = 0;
    var pendingCount = 0;
    var overdueCount = 0;

    for (var i = 0; i < tasks.length; i++) {
        totalCount++;
        if (tasks[i].completed == true) {
            completedCount++;
        }
        if (tasks[i].completed == false) {
            pendingCount++;
        }
        // BUG: Overdue check uses string comparison for dates
        if (tasks[i].dueDate != '' && tasks[i].dueDate < new Date().toISOString().split('T')[0] && tasks[i].completed == false) {
            overdueCount++;
        }
    }

    document.getElementById('total-tasks').innerText = 'Total: ' + totalCount;
    document.getElementById('completed-tasks').innerText = 'Completed: ' + completedCount;
    document.getElementById('pending-tasks').innerText = 'Pending: ' + pendingCount;
    document.getElementById('overdue-tasks').innerText = 'Overdue: ' + overdueCount;

    // BAD: Building HTML with string concatenation - XSS vulnerability
    for (var i = 0; i < searchFiltered.length; i++) {
        var task = searchFiltered[i];

        var div = document.createElement('div');
        div.className = 'task-item';
        if (task.completed) {
            div.className += ' completed';
        }
        if (task.selected) {
            div.className += ' selected-task';
        }

        // BAD: innerHTML with user input - XSS VULNERABILITY
        var isOverdue = task.dueDate != '' && task.dueDate < new Date().toISOString().split('T')[0] && !task.completed;

        var html = '';
        html += '<input type="checkbox" class="task-checkbox" ' + (task.completed ? 'checked' : '') + ' onclick="toggleTask(' + task.id + ')">';
        html += '<input type="checkbox" class="task-select" ' + (task.selected ? 'checked' : '') + ' onclick="toggleSelectTask(' + task.id + ')">';
        html += '<span class="task-text">' + task.text + '</span>'; // XSS: task.text not escaped
        html += '<div class="task-meta">';
        html += '<span class="priority-' + task.priority + '">' + task.priority + '</span>';
        html += '<span class="category-' + task.category + '">' + task.category + '</span>';
        if (task.dueDate != '' && task.dueDate != undefined) {
            html += '<span style="background:#95a5a6">' + formatDate(task.dueDate) + '</span>';
        }
        if (isOverdue) {
            html += '<span class="overdue-text">OVERDUE!</span>';
        }
        html += '</div>';
        html += '<button class="edit-btn" onclick="editTask(' + task.id + ')">Edit</button>';
        html += '<button onclick="removeTask(' + task.id + ')">Delete</button>';

        div.innerHTML = html;

        // BAD: Adding event listeners inside render loop (they accumulate on re-render)
        div.addEventListener('dragstart', function(e) {
            draggedTaskId = task.id;
        });
        div.addEventListener('dragover', function(e) {
            e.preventDefault();
        });
        div.addEventListener('drop', function(e) {
            reorderTask(draggedTaskId, task.id);
        });
        div.draggable = true;

        container.appendChild(div);
    }

    // BAD: Track render count and time
    totalRenderCount++;
    lastRenderTime = Date.now();
    console.log('Render #' + totalRenderCount + ' at ' + new Date().toString());
}

function toggleSelectTask(id) {
    // BAD: Same find-by-id loop AGAIN
    for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].id == id) {
            tasks[i].selected = !tasks[i].selected;
        }
    }
    renderTasks(); // BAD: Full re-render just to toggle a checkbox
}

function selectAllTasks() {
    // BAD: Selects ALL tasks, not just filtered ones
    for (var i = 0; i < tasks.length; i++) {
        tasks[i].selected = true;
    }
    renderTasks();
}

function deleteSelectedTasks() {
    // BAD: Save entire state before delete
    undoStack.push(JSON.parse(JSON.stringify(tasks)));

    // BUG: Modifying array while iterating forward - can skip elements
    for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].selected == true) {
            tasks.splice(i, 1);
            // BUG: After splice, i should be decremented but it isn't
        }
    }

    saveData();
    renderTasks();
    renderCalendar();
    showNotification('Selected tasks deleted!', 'success');
}

function completeSelectedTasks() {
    for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].selected == true) {
            tasks[i].completed = true;
            tasks[i].completedAt = new Date().toString();
            tasks[i].selected = false;
        }
    }

    saveData();
    renderTasks();
    showNotification('Selected tasks completed!', 'success');
}

function reorderTask(fromId, toId) {
    var fromIndex = -1;
    var toIndex = -1;

    // BAD: Two separate loops to find indices
    for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].id == fromId) {
            fromIndex = i;
        }
    }
    for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].id == toId) {
            toIndex = i;
        }
    }

    if (fromIndex > -1 && toIndex > -1) {
        var task = tasks[fromIndex];
        tasks.splice(fromIndex, 1);
        tasks.splice(toIndex, 0, task);
        saveData();
        renderTasks();
    }
}

function exportTasks() {
    // BAD: Building CSV manually with string concatenation
    var csv = 'ID,Text,Completed,Priority,Category,Due Date,Created At\n';
    for (var i = 0; i < tasks.length; i++) {
        csv += tasks[i].id + ',';
        csv += tasks[i].text + ','; // BUG: No CSV escaping - commas in text break the CSV
        csv += tasks[i].completed + ',';
        csv += tasks[i].priority + ',';
        csv += tasks[i].category + ',';
        csv += tasks[i].dueDate + ',';
        csv += tasks[i].createdAt + '\n';
    }

    // BAD: Creating and clicking a hidden link
    var blob = new Blob([csv], { type: 'text/csv' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'tasks.csv';
    a.click();
    // BUG: Never calls URL.revokeObjectURL() - memory leak

    showNotification('Tasks exported!', 'success');
}

// ============================================================
// DATE HELPERS - Badly implemented
// ============================================================

function formatDate(dateStr) {
    // BUG: Doesn't handle empty/null dates
    var parts = dateStr.split('-');
    // BUG: No validation of parts length
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    // BUG: month is 1-based in the string but array is 0-based
    return months[parseInt(parts[1]) - 1] + ' ' + parts[2] + ', ' + parts[0];
}

function getDaysInMonth(month, year) {
    // BAD: Hardcoded lookup instead of using Date object
    if (month == 0) return 31;
    if (month == 1) {
        // BUG: Incorrect leap year calculation - doesn't account for century years
        if (year % 4 == 0) return 29;
        return 28;
    }
    if (month == 2) return 31;
    if (month == 3) return 30;
    if (month == 4) return 31;
    if (month == 5) return 30;
    if (month == 6) return 31;
    if (month == 7) return 31;
    if (month == 8) return 30;
    if (month == 9) return 31;
    if (month == 10) return 30;
    if (month == 11) return 31;
    return 30; // BAD: Default fallback
}

function getFirstDayOfMonth(month, year) {
    return new Date(year, month, 1).getDay();
}

function isToday(day, month, year) {
    var today = new Date();
    return day == today.getDate() && month == today.getMonth() && year == today.getFullYear();
}

// BAD: Duplicated date comparison logic
function isDateBefore(date1, date2) {
    // BUG: String comparison of dates
    return date1 < date2;
}

function isDateAfter(date1, date2) {
    // BUG: String comparison of dates
    return date1 > date2;
}

function isDateEqual(date1, date2) {
    return date1 == date2;
}

function dateToString(year, month, day) {
    // BUG: Doesn't zero-pad month and day, causing date comparison issues
    return year + '-' + (month + 1) + '-' + day;
}

// ============================================================
// CALENDAR FUNCTIONS
// ============================================================

function renderCalendar() {
    var grid = document.getElementById('calendar-grid');
    grid.innerHTML = '';

    var monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'];
    // BAD: This array is recreated every render

    document.getElementById('calendar-month-year').innerText = monthNames[currentMonth] + ' ' + currentYear;

    // Day headers
    var dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    for (var i = 0; i < dayNames.length; i++) {
        var header = document.createElement('div');
        header.className = 'calendar-header';
        header.innerText = dayNames[i];
        grid.appendChild(header);
    }

    var firstDay = getFirstDayOfMonth(currentMonth, currentYear);
    var daysInMonth = getDaysInMonth(currentMonth, currentYear);
    var daysInPrevMonth = getDaysInMonth(currentMonth - 1, currentYear); // BUG: month -1 can be -1 for January

    // Previous month days
    for (var i = firstDay - 1; i >= 0; i--) {
        var dayDiv = document.createElement('div');
        dayDiv.className = 'calendar-day other-month';
        dayDiv.innerHTML = '<div class="day-number">' + (daysInPrevMonth - i) + '</div>';
        grid.appendChild(dayDiv);
    }

    // Current month days
    for (var day = 1; day <= daysInMonth; day++) {
        var dayDiv = document.createElement('div');
        dayDiv.className = 'calendar-day';
        if (isToday(day, currentMonth, currentYear)) {
            dayDiv.className += ' today';
        }

        var dateStr = dateToString(currentYear, currentMonth, day);
        var dayHtml = '<div class="day-number">' + day + '</div>';

        // BAD PERFORMANCE: For each day, loop through ALL events and ALL tasks
        var dayEvents = [];
        for (var e = 0; e < events.length; e++) {
            if (events[e].date == dateStr) {
                dayEvents.push(events[e]);
            }
            // BAD: Also check recurring events by re-checking every event
            if (events[e].repeat == 'daily') {
                dayEvents.push(events[e]);
            }
            if (events[e].repeat == 'weekly') {
                // BUG: Incorrect weekly repeat check
                var eventDate = new Date(events[e].date);
                var currentDate = new Date(currentYear, currentMonth, day);
                if (eventDate.getDay() == currentDate.getDay()) {
                    dayEvents.push(events[e]);
                }
            }
            if (events[e].repeat == 'monthly') {
                // BUG: Only checks day number, not if it's after the start date
                var eventDay = events[e].date.split('-')[2];
                if (parseInt(eventDay) == day) {
                    dayEvents.push(events[e]);
                }
            }
            if (events[e].repeat == 'yearly') {
                var eventParts = events[e].date.split('-');
                // BUG: month comparison off-by-one since dateToString adds 1
                if (parseInt(eventParts[1]) == currentMonth + 1 && parseInt(eventParts[2]) == day) {
                    dayEvents.push(events[e]);
                }
            }
        }

        // BAD: Duplicate events can appear due to recurring logic above
        for (var e = 0; e < dayEvents.length; e++) {
            if (e < 3) { // Only show first 3
                // BAD: Adding inline onclick with event id directly in the string - XSS and terrible pattern
                dayHtml += '<div class="day-event" style="background:' + dayEvents[e].color + '">' + dayEvents[e].title + '<button class="day-event-delete-btn" onclick="event.stopPropagation();deleteEventFromCalendarDay(' + dayEvents[e].id + ',' + day + ',' + currentMonth + ',' + currentYear + ')">X</button></div>';
            }
        }
        if (dayEvents.length > 3) {
            dayHtml += '<div class="day-event" style="background:#95a5a6">+' + (dayEvents.length - 3) + ' more</div>';
        }

        // Count tasks due on this day - BAD: Another loop through all tasks
        var taskCount = 0;
        for (var t = 0; t < tasks.length; t++) {
            if (tasks[t].dueDate == dateStr) {
                taskCount++;
            }
        }
        if (taskCount > 0) {
            dayHtml += '<div class="day-task-count">' + taskCount + ' task(s)</div>';
        }

        dayDiv.innerHTML = dayHtml;

        // BAD: Creating closure in loop - classic bug (but using var so day is shared)
        // Actually this works because day is being captured as the loop variable
        // But using let would be better practice
        (function(d, de) {
            dayDiv.onclick = function() {
                showDayDetail(d, currentMonth, currentYear, de);
            };
        })(day, dayEvents);

        grid.appendChild(dayDiv);
    }

    // Fill remaining days
    var totalCells = firstDay + daysInMonth;
    var remaining = 7 - (totalCells % 7);
    if (remaining < 7) {
        for (var i = 1; i <= remaining; i++) {
            var dayDiv = document.createElement('div');
            dayDiv.className = 'calendar-day other-month';
            dayDiv.innerHTML = '<div class="day-number">' + i + '</div>';
            grid.appendChild(dayDiv);
        }
    }
}

function showDayDetail(day, month, year, dayEvents) {
    var detail = document.getElementById('day-detail');
    detail.style.display = 'block';

    var monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'];
    // BAD: This same array exists in renderCalendar - duplicated

    document.getElementById('day-detail-title').innerText = monthNames[month] + ' ' + day + ', ' + year;

    var list = document.getElementById('day-events-list');
    list.innerHTML = '';

    var dateStr = dateToString(year, month, day);

    // BAD: Loop through ALL events AGAIN to find ones for this day
    // (we already had dayEvents parameter but ignore it partially)
    // BAD: Store selected day globally for the delete buttons to use
    window._selectedDetailDay = day;
    window._selectedDetailMonth = month;
    window._selectedDetailYear = year;
    window._selectedDetailDateStr = dateStr;

    for (var i = 0; i < events.length; i++) {
        if (events[i].date == dateStr) {
            var div = document.createElement('div');
            div.style.padding = '8px';
            div.style.marginBottom = '5px';
            div.style.borderLeft = '4px solid ' + events[i].color;
            div.style.background = '#f9f9f9';
            div.style.display = 'flex';
            div.style.justifyContent = 'space-between';
            div.style.alignItems = 'center';
            // BAD: Inline styles instead of classes
            // BAD: innerHTML with delete button using global function and event id
            div.innerHTML = '<div><strong>' + events[i].title + '</strong><br>' +
                '<small>' + events[i].startTime + ' - ' + events[i].endTime + '</small><br>' +
                '<small>' + events[i].description + '</small></div>' +
                '<button style="padding:6px 12px;border:none;background:#e74c3c;color:white;cursor:pointer;border-radius:4px;font-size:12px;" onclick="deleteEventFromDayDetail(' + events[i].id + ')">Delete</button>';
            list.appendChild(div);
        }
    }

    // Also show tasks - BAD: Loop through ALL tasks AGAIN
    for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].dueDate == dateStr) {
            var div = document.createElement('div');
            div.style.padding = '8px';
            div.style.marginBottom = '5px';
            div.style.borderLeft = '4px solid #e74c3c';
            div.style.background = '#fef9f9';
            div.innerHTML = '<strong>Task: </strong>' + tasks[i].text +
                ' <small>(' + tasks[i].priority + ')</small>';
            list.appendChild(div);
        }
    }

    if (list.children.length == 0) {
        list.innerHTML = '<p style="color:#999">No events or tasks for this day.</p>';
    }
}

function closeDayDetail() {
    document.getElementById('day-detail').style.display = 'none';
}

function prevMonth() {
    currentMonth--;
    if (currentMonth < 0) {
        currentMonth = 11;
        currentYear--;
    }
    renderCalendar();
    // BUG: Doesn't update any other views
}

function nextMonth() {
    currentMonth++;
    if (currentMonth > 11) {
        currentMonth = 0;
        currentYear++;
    }
    renderCalendar();
}

function goToToday() {
    currentMonth = new Date().getMonth();
    currentYear = new Date().getFullYear();
    renderCalendar();
}

// ============================================================
// EVENT FUNCTIONS
// ============================================================

function addEvent() {
    var title = document.getElementById('event-title').value;
    var description = document.getElementById('event-description').value;
    var date = document.getElementById('event-date').value;
    var startTime = document.getElementById('event-start-time').value;
    var endTime = document.getElementById('event-end-time').value;
    var type = document.getElementById('event-type').value;
    var repeat = document.getElementById('event-repeat').value;
    var color = document.getElementById('event-color').value;

    // BAD: Validation is minimal and repetitive
    if (title == '' || title == null || title == undefined) {
        showNotification('Please enter an event title!', 'error');
        return;
    }
    if (date == '' || date == null || date == undefined) {
        showNotification('Please select a date!', 'error');
        return;
    }
    if (startTime == '' || startTime == null || startTime == undefined) {
        showNotification('Please select a start time!', 'error');
        return;
    }
    if (endTime == '' || endTime == null || endTime == undefined) {
        showNotification('Please select an end time!', 'error');
        return;
    }

    // BUG: Doesn't check if end time is after start time
    // BUG: Doesn't check for overlapping events

    var event = {
        id: eventIdCounter++,
        title: title,
        description: description,
        date: date,
        startTime: startTime,
        endTime: endTime,
        type: type,
        repeat: repeat,
        color: color,
        createdAt: new Date().toString(),
        reminders: [],
        attendees: [],
        location: '',
        // BUG: No timezone handling
    };

    events.push(event);
    saveData();

    // BAD: Doesn't clear inputs
    document.getElementById('event-title').value = '';
    document.getElementById('event-description').value = '';
    // BUG: Forgot to clear date, times, and other fields

    renderEvents();
    renderCalendar();

    showNotification('Event added successfully!', 'success');
    console.log('Event added: ' + event.title);
}

function removeEvent(id) {
    // BAD: Same find-and-splice pattern duplicated from removeTask
    var index = -1;
    for (var i = 0; i < events.length; i++) {
        if (events[i].id == id) {
            index = i;
        }
        // BUG: Same no-break bug as removeTask
    }

    if (index > -1) {
        events.splice(index, 1);
        saveData();
        renderEvents();
        renderCalendar();
        showNotification('Event removed!', 'success');
    } else {
        showNotification('Event not found!', 'error');
    }
}

function editEvent(id) {
    // BAD: Same find-by-loop pattern AGAIN
    var event = null;
    for (var i = 0; i < events.length; i++) {
        if (events[i].id == id) {
            event = events[i];
        }
    }

    if (event == null) {
        showNotification('Event not found!', 'error');
        return;
    }

    // BAD: Using prompt() AGAIN for editing
    var newTitle = prompt('Edit event title:', event.title);
    if (newTitle != null && newTitle != '') {
        event.title = newTitle;
    }
    var newDesc = prompt('Edit description:', event.description);
    if (newDesc != null) {
        event.description = newDesc;
    }
    var newDate = prompt('Edit date (YYYY-MM-DD):', event.date);
    if (newDate != null && newDate != '') {
        // BUG: No date validation
        event.date = newDate;
    }
    var newStartTime = prompt('Edit start time (HH:MM):', event.startTime);
    if (newStartTime != null && newStartTime != '') {
        event.startTime = newStartTime;
    }
    var newEndTime = prompt('Edit end time (HH:MM):', event.endTime);
    if (newEndTime != null && newEndTime != '') {
        event.endTime = newEndTime;
    }

    saveData();
    renderEvents();
    renderCalendar();
    showNotification('Event updated!', 'success');
}

function renderEvents() {
    var container = document.getElementById('event-list');
    container.innerHTML = ''; // BAD: Same destroy-and-rebuild approach

    // BAD: Sort events by date using bubble sort AGAIN (copied from renderTasks)
    var sortedEvents = JSON.parse(JSON.stringify(events));
    for (var i = 0; i < sortedEvents.length; i++) {
        for (var j = 0; j < sortedEvents.length - 1; j++) {
            // BUG: String comparison for dates AGAIN
            if (sortedEvents[j].date > sortedEvents[j + 1].date) {
                var temp = sortedEvents[j];
                sortedEvents[j] = sortedEvents[j + 1];
                sortedEvents[j + 1] = temp;
            }
            // BUG: Doesn't sort by time within same date
        }
    }

    for (var i = 0; i < sortedEvents.length; i++) {
        var event = sortedEvents[i];
        var div = document.createElement('div');
        div.className = 'event-item';
        div.style.borderLeftColor = event.color;

        // BAD: innerHTML with user data AGAIN - XSS
        var html = '';
        html += '<div class="event-info">';
        html += '<h4>' + event.title + '</h4>';
        html += '<p>' + formatDate(event.date) + ' | ' + event.startTime + ' - ' + event.endTime + '</p>';
        html += '<p>' + event.description + '</p>';
        html += '<p><small>Type: ' + event.type + ' | Repeat: ' + event.repeat + '</small></p>';
        html += '</div>';
        html += '<button class="edit-event-btn" onclick="editEvent(' + event.id + ')">Edit</button>';
        html += '<button onclick="removeEvent(' + event.id + ')">Delete</button>';

        div.innerHTML = html;
        container.appendChild(div);
    }

    if (sortedEvents.length == 0) {
        container.innerHTML = '<p style="color:#999;text-align:center">No events yet. Add your first event!</p>';
    }
}

// ============================================================
// NOTIFICATION SYSTEM
// ============================================================

function showNotification(message, type) {
    var area = document.getElementById('notification-area');

    var notif = document.createElement('div');
    notif.className = 'notification ' + type;
    notif.innerText = message;
    notif.id = 'notif-' + notificationCount++;

    area.appendChild(notif);

    // BAD: Creating a new timeout for every notification - no cleanup
    setTimeout(function() {
        // BUG: If notification was already removed, this errors silently
        if (notif.parentNode) {
            notif.parentNode.removeChild(notif);
        }
    }, 3000);

    // BAD: Also log to console
    console.log('NOTIFICATION [' + type + ']: ' + message);
}

// ============================================================
// SEARCH & FILTER HELPERS
// ============================================================

// BAD: These functions mostly duplicate what's already in renderTasks

function searchTasks(query) {
    var results = [];
    for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].text.toLowerCase().indexOf(query.toLowerCase()) > -1) {
            results.push(tasks[i]);
        }
    }
    return results;
}

function filterTasksByPriority(taskList, priority) {
    var results = [];
    for (var i = 0; i < taskList.length; i++) {
        if (taskList[i].priority == priority) {
            results.push(taskList[i]);
        }
    }
    return results;
}

function filterTasksByCategory(taskList, category) {
    var results = [];
    for (var i = 0; i < taskList.length; i++) {
        if (taskList[i].category == category) {
            results.push(taskList[i]);
        }
    }
    return results;
}

function filterTasksByStatus(taskList, completed) {
    var results = [];
    for (var i = 0; i < taskList.length; i++) {
        if (taskList[i].completed == completed) {
            results.push(taskList[i]);
        }
    }
    return results;
}

function getTasksByDate(date) {
    var results = [];
    for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].dueDate == date) {
            results.push(tasks[i]);
        }
    }
    return results;
}

function getEventsByDate(date) {
    var results = [];
    for (var i = 0; i < events.length; i++) {
        if (events[i].date == date) {
            results.push(events[i]);
        }
    }
    return results;
}

function getOverdueTasks() {
    var results = [];
    var today = new Date().toISOString().split('T')[0];
    for (var i = 0; i < tasks.length; i++) {
        // BUG: String comparison of dates AGAIN
        if (tasks[i].dueDate < today && tasks[i].completed == false && tasks[i].dueDate != '') {
            results.push(tasks[i]);
        }
    }
    return results;
}

function getUpcomingEvents() {
    var results = [];
    var today = new Date().toISOString().split('T')[0];
    for (var i = 0; i < events.length; i++) {
        if (events[i].date >= today) {
            results.push(events[i]);
        }
    }
    return results;
}

// ============================================================
// UNDO / REDO (barely functional)
// ============================================================

function undo() {
    if (undoStack.length > 0) {
        redoStack.push(JSON.parse(JSON.stringify(tasks)));
        tasks = undoStack.pop();
        saveData();
        renderTasks();
        renderCalendar();
        showNotification('Undo successful!', 'success');
    } else {
        showNotification('Nothing to undo!', 'warning');
    }
}

function redo() {
    if (redoStack.length > 0) {
        undoStack.push(JSON.parse(JSON.stringify(tasks)));
        tasks = redoStack.pop();
        saveData();
        renderTasks();
        renderCalendar();
        showNotification('Redo successful!', 'success');
    } else {
        showNotification('Nothing to redo!', 'warning');
    }
}

// ============================================================
// KEYBOARD SHORTCUTS
// ============================================================

// BAD: Global keydown listener with no cleanup
document.addEventListener('keydown', function(e) {
    // BAD: Checking key codes with magic strings
    if (e.ctrlKey && e.key == 'z') {
        undo();
    }
    if (e.ctrlKey && e.key == 'y') {
        redo();
    }
    if (e.key == 'Delete') {
        deleteSelectedTasks();
    }
    // BUG: These shortcuts fire even when typing in input fields
});

// ============================================================
// AUTO-SAVE (redundant since we save on every action)
// ============================================================

// BAD: setInterval that saves every 5 seconds, even when nothing changed
autoSaveInterval = setInterval(function() {
    saveData();
    console.log('Auto-saved at ' + new Date().toString());
}, 5000);

// ============================================================
// REMINDER CHECKER - BAD: Polls every second
// ============================================================

setInterval(function() {
    var now = new Date();
    var currentTime = now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');
    var currentDate = now.toISOString().split('T')[0];

    // BAD: Loops through ALL events every second
    for (var i = 0; i < events.length; i++) {
        if (events[i].date == currentDate && events[i].startTime == currentTime) {
            // BUG: This will fire every second during the matching minute (60 times!)
            showNotification('Event starting now: ' + events[i].title, 'warning');
        }
    }

    // BAD: Also check overdue tasks every second
    for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].dueDate == currentDate && tasks[i].completed == false) {
            // BUG: This will spam notifications for tasks due today
            // Only saved by the fact we check date but not time
        }
    }
}, 1000);

// ============================================================
// STATISTICS FUNCTIONS (unused but bloat the file)
// ============================================================

function getTaskCompletionRate() {
    if (tasks.length == 0) return 0;
    var completed = 0;
    for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].completed) completed++;
    }
    return (completed / tasks.length) * 100;
}

function getAverageTaskAge() {
    if (tasks.length == 0) return 0;
    var totalAge = 0;
    for (var i = 0; i < tasks.length; i++) {
        var created = new Date(tasks[i].createdAt);
        var now = new Date();
        totalAge += (now - created);
    }
    return totalAge / tasks.length / (1000 * 60 * 60 * 24); // Convert to days
}

function getMostProductiveDay() {
    var dayCounts = {};
    for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].completed && tasks[i].completedAt) {
            var day = new Date(tasks[i].completedAt).getDay();
            if (dayCounts[day]) {
                dayCounts[day]++;
            } else {
                dayCounts[day] = 1;
            }
        }
    }
    var maxDay = 0;
    var maxCount = 0;
    for (var day in dayCounts) {
        if (dayCounts[day] > maxCount) {
            maxCount = dayCounts[day];
            maxDay = day;
        }
    }
    var dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return dayNames[maxDay];
}

function getTasksByMonth() {
    var monthCounts = {};
    for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].dueDate) {
            var month = tasks[i].dueDate.substring(0, 7);
            if (monthCounts[month]) {
                monthCounts[month]++;
            } else {
                monthCounts[month] = 1;
            }
        }
    }
    return monthCounts;
}

function getEventsByType() {
    var typeCounts = {};
    for (var i = 0; i < events.length; i++) {
        if (typeCounts[events[i].type]) {
            typeCounts[events[i].type]++;
        } else {
            typeCounts[events[i].type] = 1;
        }
    }
    return typeCounts;
}

// BAD: Dead code - function that's never called
function calculateProductivityScore() {
    var score = 0;
    var completionRate = getTaskCompletionRate();
    score += completionRate * 0.5;
    var overdueTasks = getOverdueTasks();
    score -= overdueTasks.length * 5;
    if (score < 0) score = 0;
    if (score > 100) score = 100;
    return Math.round(score);
}

// BAD: Another dead function
function generateWeeklyReport() {
    var report = '=== Weekly Report ===\n';
    report += 'Total Tasks: ' + tasks.length + '\n';
    report += 'Completed: ' + filterTasksByStatus(tasks, true).length + '\n';
    report += 'Pending: ' + filterTasksByStatus(tasks, false).length + '\n';
    report += 'Overdue: ' + getOverdueTasks().length + '\n';
    report += 'Completion Rate: ' + getTaskCompletionRate().toFixed(1) + '%\n';
    report += 'Most Productive Day: ' + getMostProductiveDay() + '\n';
    report += 'Total Events: ' + events.length + '\n';
    report += 'Upcoming Events: ' + getUpcomingEvents().length + '\n';
    report += 'Productivity Score: ' + calculateProductivityScore() + '/100\n';
    return report;
}

// BAD: Yet another dead function
function importTasks(csvString) {
    var lines = csvString.split('\n');
    for (var i = 1; i < lines.length; i++) { // Skip header
        var parts = lines[i].split(',');
        // BUG: Splitting on comma breaks if task text contains commas
        if (parts.length >= 6) {
            var task = {
                id: taskIdCounter++,
                text: parts[1],
                completed: parts[2] == 'true',
                priority: parts[3],
                category: parts[4],
                dueDate: parts[5],
                createdAt: new Date().toString(),
                completedAt: null,
                notes: '',
                subtasks: [],
                tags: [],
                selected: false,
                color: 'green'
            };
            tasks.push(task);
        }
    }
    saveData();
    renderTasks();
}

// ============================================================
// CALENDAR EVENT DELETION FUNCTIONS
// Terrible code: duplicated logic, global mutable state,
// no error handling, hidden bugs, spaghetti flow
// ============================================================

// BAD: More global state for the confirmation dialog
var pendingDeleteAction = null;
var pendingDeleteEventIds = [];
var pendingDeleteCallback = null;
var calendarDeleteHistory = [];
var deleteConfirmationCount = 0;
var isDeleteInProgress = false;
var lastDeletedEvents = [];
var deleteBatchSize = 0;
var deleteErrorCount = 0;

// Delete a single event by clicking the "X" button on a calendar day cell
function deleteEventFromCalendarDay(eventId, day, month, year) {
    // BAD: Same find-by-id loop duplicated from removeEvent, removeTask, editTask, etc.
    var foundEvent = null;
    var foundIndex = -1;
    for (var i = 0; i < events.length; i++) {
        if (events[i].id == eventId) {
            foundEvent = events[i];
            foundIndex = i;
        }
        // BUG: Doesn't break after finding - iterates through ALL events
    }

    if (foundEvent == null) {
        showNotification('Event not found in calendar!', 'error');
        console.log('ERROR: Event not found with id: ' + eventId);
        return;
    }

    // BAD: Using confirm() - terrible UX, blocks the thread
    var userConfirmed = confirm('Are you sure you want to delete "' + foundEvent.title + '" from the calendar?');

    if (userConfirmed) {
        // BAD: Save entire events array to history before every single delete
        calendarDeleteHistory.push(JSON.parse(JSON.stringify(events)));
        lastDeletedEvents.push(JSON.parse(JSON.stringify(foundEvent)));

        // BAD: Find the index AGAIN even though we already found it above
        for (var i = 0; i < events.length; i++) {
            if (events[i].id == eventId) {
                events.splice(i, 1);
                break; // At least this one breaks, but we already had the index...
            }
        }

        saveData();
        // BAD: Save additional "delete log" to localStorage
        localStorage.setItem('lastDeletedEventId', eventId);
        localStorage.setItem('lastDeletedEventTitle', foundEvent.title);
        localStorage.setItem('lastDeletedEventDate', foundEvent.date);
        localStorage.setItem('deleteCount', (parseInt(localStorage.getItem('deleteCount') || '0') + 1).toString());

        renderCalendar();
        renderEvents();
        renderTasks(); // BAD: Why re-render tasks when deleting an event?

        showNotification('Event "' + foundEvent.title + '" deleted from calendar!', 'success');
        console.log('Deleted event from calendar day: ' + foundEvent.title);
        console.log('Day: ' + day + ', Month: ' + month + ', Year: ' + year);
        console.log('Remaining events: ' + events.length);
    } else {
        showNotification('Delete cancelled.', 'warning');
        console.log('User cancelled delete for event: ' + foundEvent.title);
    }
}

// Delete a single event from the day detail panel
function deleteEventFromDayDetail(eventId) {
    // BAD: EXACT same logic as deleteEventFromCalendarDay - copy-pasted
    var foundEvent = null;
    var foundIndex = -1;
    for (var i = 0; i < events.length; i++) {
        if (events[i].id == eventId) {
            foundEvent = events[i];
            foundIndex = i;
        }
    }

    if (foundEvent == null) {
        showNotification('Event not found!', 'error');
        return;
    }

    // BAD: Another confirm() call
    var userConfirmed = confirm('Delete "' + foundEvent.title + '" from this day?');

    if (userConfirmed) {
        calendarDeleteHistory.push(JSON.parse(JSON.stringify(events)));
        lastDeletedEvents.push(JSON.parse(JSON.stringify(foundEvent)));

        // BAD: Find index AGAIN
        for (var i = 0; i < events.length; i++) {
            if (events[i].id == eventId) {
                events.splice(i, 1);
                break;
            }
        }

        saveData();

        // BAD: Re-render EVERYTHING
        renderCalendar();
        renderEvents();
        renderTasks();

        // BAD: Re-open the day detail with stale global state
        // BUG: Uses window globals that may be outdated if month changed
        showDayDetail(window._selectedDetailDay, window._selectedDetailMonth, window._selectedDetailYear, []);

        showNotification('Event deleted!', 'success');
    }
}

// Delete ALL events on the currently selected day in detail view
function deleteAllEventsOnSelectedDay() {
    var dateStr = window._selectedDetailDateStr;

    if (dateStr == null || dateStr == undefined || dateStr == '') {
        showNotification('No day selected!', 'error');
        return;
    }

    // BAD: Count events first by looping, then loop AGAIN to delete
    var count = 0;
    for (var i = 0; i < events.length; i++) {
        if (events[i].date == dateStr) {
            count++;
        }
    }

    if (count == 0) {
        showNotification('No events to delete on this day!', 'warning');
        return;
    }

    var userConfirmed = confirm('Delete all ' + count + ' events on this day?');

    if (userConfirmed) {
        calendarDeleteHistory.push(JSON.parse(JSON.stringify(events)));

        // BUG: Same forward-iteration-with-splice bug as deleteSelectedTasks
        // Some events will be skipped!
        for (var i = 0; i < events.length; i++) {
            if (events[i].date == dateStr) {
                lastDeletedEvents.push(JSON.parse(JSON.stringify(events[i])));
                events.splice(i, 1);
                // BUG: i is NOT decremented, so the next event at index i is skipped
            }
        }

        saveData();
        renderCalendar();
        renderEvents();
        renderTasks();

        // BAD: Re-open detail view which now shows nothing
        showDayDetail(window._selectedDetailDay, window._selectedDetailMonth, window._selectedDetailYear, []);

        showNotification('All events on this day deleted!', 'success');
        console.log('Deleted all events on: ' + dateStr);
    }
}

// Same as above but also closes the detail panel
function deleteAndCloseDetail() {
    // BAD: Entire function is copy-pasted from deleteAllEventsOnSelectedDay with one extra line
    var dateStr = window._selectedDetailDateStr;

    if (dateStr == null || dateStr == undefined || dateStr == '') {
        showNotification('No day selected!', 'error');
        return;
    }

    var count = 0;
    for (var i = 0; i < events.length; i++) {
        if (events[i].date == dateStr) {
            count++;
        }
    }

    if (count == 0) {
        showNotification('No events to delete on this day!', 'warning');
        return;
    }

    var userConfirmed = confirm('Delete all ' + count + ' events and close?');

    if (userConfirmed) {
        calendarDeleteHistory.push(JSON.parse(JSON.stringify(events)));

        // BUG: Same forward-splice bug AGAIN
        for (var i = 0; i < events.length; i++) {
            if (events[i].date == dateStr) {
                lastDeletedEvents.push(JSON.parse(JSON.stringify(events[i])));
                events.splice(i, 1);
            }
        }

        saveData();
        renderCalendar();
        renderEvents();
        renderTasks();
        closeDayDetail(); // The ONE line that's different from deleteAllEventsOnSelectedDay

        showNotification('All events deleted and panel closed!', 'success');
    }
}

// Delete ALL visible events in the current calendar month
function deleteAllEventsFromCalendar() {
    // BAD: Recalculate days in month by calling the buggy getDaysInMonth
    var daysInMonth = getDaysInMonth(currentMonth, currentYear);

    // BAD: Build list of all dates in current month by looping
    var monthDates = [];
    for (var d = 1; d <= daysInMonth; d++) {
        monthDates.push(dateToString(currentYear, currentMonth, d));
    }

    // BAD: Now loop through ALL events and check against ALL dates
    var eventsToDelete = [];
    for (var i = 0; i < events.length; i++) {
        for (var j = 0; j < monthDates.length; j++) {
            if (events[i].date == monthDates[j]) {
                eventsToDelete.push(events[i]);
            }
        }
        // BAD: Also add recurring events - but this logic is DIFFERENT from renderCalendar
        if (events[i].repeat == 'daily') {
            eventsToDelete.push(events[i]);
        }
        if (events[i].repeat == 'weekly') {
            eventsToDelete.push(events[i]);
        }
        if (events[i].repeat == 'monthly') {
            eventsToDelete.push(events[i]);
        }
    }

    // BUG: eventsToDelete may contain duplicates due to recurring logic
    // BAD: No deduplication

    if (eventsToDelete.length == 0) {
        showNotification('No events found in this month!', 'warning');
        return;
    }

    // BAD: Use the custom confirmation dialog instead of confirm() this time (inconsistent UI)
    pendingDeleteAction = 'deleteAllMonth';
    pendingDeleteEventIds = [];
    for (var i = 0; i < eventsToDelete.length; i++) {
        pendingDeleteEventIds.push(eventsToDelete[i].id);
    }
    // BUG: pendingDeleteEventIds may have duplicate IDs from recurring events

    var monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'];
    // BAD: monthNames array duplicated AGAIN

    document.getElementById('confirm-delete-message').innerText =
        'Are you sure you want to delete ' + eventsToDelete.length + ' events from ' + monthNames[currentMonth] + ' ' + currentYear + '?';
    document.getElementById('calendar-delete-confirm').style.display = 'block';

    console.log('Pending delete of ' + eventsToDelete.length + ' events');
    console.log('Event IDs: ' + JSON.stringify(pendingDeleteEventIds));
}

// Delete events within a user-specified date range
function deleteEventsByDateRange() {
    // BAD: Using prompt() for date input
    var startDate = prompt('Enter start date (YYYY-MM-DD):');
    if (startDate == null || startDate == '') {
        showNotification('Cancelled.', 'warning');
        return;
    }

    var endDate = prompt('Enter end date (YYYY-MM-DD):');
    if (endDate == null || endDate == '') {
        showNotification('Cancelled.', 'warning');
        return;
    }

    // BUG: No validation that startDate is before endDate
    // BUG: No validation of date format at all
    // BUG: String comparison of dates (same bug as everywhere else)

    var eventsToDelete = [];
    for (var i = 0; i < events.length; i++) {
        // BUG: String comparison - "2024-2-5" >= "2024-10-1" is wrong
        if (events[i].date >= startDate && events[i].date <= endDate) {
            eventsToDelete.push(events[i]);
        }
    }

    if (eventsToDelete.length == 0) {
        showNotification('No events found in this date range!', 'warning');
        return;
    }

    pendingDeleteAction = 'deleteByRange';
    pendingDeleteEventIds = [];
    for (var i = 0; i < eventsToDelete.length; i++) {
        pendingDeleteEventIds.push(eventsToDelete[i].id);
    }

    document.getElementById('confirm-delete-message').innerText =
        'Delete ' + eventsToDelete.length + ' events between ' + startDate + ' and ' + endDate + '?';
    document.getElementById('calendar-delete-confirm').style.display = 'block';
}

// Delete all events in the past
function deletePastEvents() {
    var today = new Date().toISOString().split('T')[0];

    var pastEvents = [];
    for (var i = 0; i < events.length; i++) {
        // BUG: String comparison of dates
        if (events[i].date < today) {
            pastEvents.push(events[i]);
        }
    }

    if (pastEvents.length == 0) {
        showNotification('No past events to delete!', 'warning');
        return;
    }

    pendingDeleteAction = 'deletePast';
    pendingDeleteEventIds = [];
    for (var i = 0; i < pastEvents.length; i++) {
        pendingDeleteEventIds.push(pastEvents[i].id);
    }

    document.getElementById('confirm-delete-message').innerText =
        'Delete ' + pastEvents.length + ' past events?';
    document.getElementById('calendar-delete-confirm').style.display = 'block';
}

// Delete events by type
function deleteEventsByTypeFromCalendar() {
    // BAD: Using prompt() for type selection
    var type = prompt('Enter event type to delete (appointment/meeting/reminder/birthday):');

    if (type == null || type == '') {
        showNotification('Cancelled.', 'warning');
        return;
    }

    // BAD: No validation that type is one of the valid options
    // BUG: Case-sensitive comparison - "Meeting" won't match "meeting"

    var typeEvents = [];
    for (var i = 0; i < events.length; i++) {
        if (events[i].type == type) {
            typeEvents.push(events[i]);
        }
    }

    if (typeEvents.length == 0) {
        showNotification('No events of type "' + type + '" found!', 'warning');
        return;
    }

    pendingDeleteAction = 'deleteByType';
    pendingDeleteEventIds = [];
    for (var i = 0; i < typeEvents.length; i++) {
        pendingDeleteEventIds.push(typeEvents[i].id);
    }

    document.getElementById('confirm-delete-message').innerText =
        'Delete ' + typeEvents.length + ' events of type "' + type + '"?';
    document.getElementById('calendar-delete-confirm').style.display = 'block';
}

// Delete events matching a search term
function deleteEventsBySearchFromCalendar() {
    var searchInput = document.getElementById('calendar-delete-search');
    var searchText = searchInput.value;

    if (searchText == '' || searchText == null || searchText == undefined) {
        showNotification('Please enter a search term!', 'error');
        return;
    }

    var matchingEvents = [];
    for (var i = 0; i < events.length; i++) {
        // BAD: Only searches title, not description
        // BAD: toLowerCase() called on every iteration
        if (events[i].title.toLowerCase().indexOf(searchText.toLowerCase()) > -1) {
            matchingEvents.push(events[i]);
        }
        // BAD: Also search description separately (another pass over strings)
        if (events[i].description.toLowerCase().indexOf(searchText.toLowerCase()) > -1) {
            // BUG: May add same event twice if it matches both title and description
            matchingEvents.push(events[i]);
        }
    }

    if (matchingEvents.length == 0) {
        showNotification('No events matching "' + searchText + '" found!', 'warning');
        return;
    }

    pendingDeleteAction = 'deleteBySearch';
    pendingDeleteEventIds = [];
    for (var i = 0; i < matchingEvents.length; i++) {
        pendingDeleteEventIds.push(matchingEvents[i].id);
    }
    // BUG: pendingDeleteEventIds may have duplicate IDs

    document.getElementById('confirm-delete-message').innerText =
        'Delete ' + matchingEvents.length + ' events matching "' + searchText + '"?';
    document.getElementById('calendar-delete-confirm').style.display = 'block';
}

// Actually perform the pending delete (called by the confirmation dialog)
function confirmCalendarDelete() {
    if (pendingDeleteEventIds.length == 0) {
        showNotification('No events to delete!', 'error');
        cancelCalendarDelete();
        return;
    }

    isDeleteInProgress = true;
    deleteConfirmationCount++;
    deleteBatchSize = pendingDeleteEventIds.length;
    deleteErrorCount = 0;

    // BAD: Save entire state
    calendarDeleteHistory.push(JSON.parse(JSON.stringify(events)));

    // BAD: O(n*m) deletion - for each ID, loop through all events
    var deletedCount = 0;
    for (var i = 0; i < pendingDeleteEventIds.length; i++) {
        var deleteId = pendingDeleteEventIds[i];
        var found = false;

        // BAD: Same find-and-splice pattern for EACH event to delete
        for (var j = 0; j < events.length; j++) {
            if (events[j].id == deleteId) {
                lastDeletedEvents.push(JSON.parse(JSON.stringify(events[j])));
                events.splice(j, 1);
                deletedCount++;
                found = true;
                break;
            }
        }

        if (!found) {
            // BUG: May "not find" events due to duplicate IDs in pendingDeleteEventIds
            // After first deletion, the duplicate ID won't find anything
            deleteErrorCount++;
            console.log('WARNING: Event with id ' + deleteId + ' not found during batch delete');
        }
    }

    // BAD: Save to localStorage with excessive metadata
    saveData();
    localStorage.setItem('lastBatchDeleteCount', deletedCount);
    localStorage.setItem('lastBatchDeleteErrors', deleteErrorCount);
    localStorage.setItem('lastBatchDeleteAction', pendingDeleteAction);
    localStorage.setItem('lastBatchDeleteTime', new Date().toString());
    localStorage.setItem('totalDeleteConfirmations', deleteConfirmationCount);

    // BAD: Clear the pending state
    pendingDeleteAction = null;
    pendingDeleteEventIds = [];
    isDeleteInProgress = false;

    // Hide confirmation dialog
    document.getElementById('calendar-delete-confirm').style.display = 'none';

    // BAD: Re-render EVERYTHING
    renderCalendar();
    renderEvents();
    renderTasks(); // BAD: Why?
    closeDayDetail();

    showNotification('Deleted ' + deletedCount + ' events!' + (deleteErrorCount > 0 ? ' (' + deleteErrorCount + ' errors)' : ''), 'success');

    console.log('Batch delete complete. Deleted: ' + deletedCount + ', Errors: ' + deleteErrorCount);
    console.log('Action was: ' + pendingDeleteAction); // BUG: pendingDeleteAction was just set to null above, logs null
    console.log('Events remaining: ' + events.length);
}

// Cancel the pending delete
function cancelCalendarDelete() {
    pendingDeleteAction = null;
    pendingDeleteEventIds = [];
    document.getElementById('calendar-delete-confirm').style.display = 'none';
    showNotification('Delete cancelled.', 'warning');
}

// Undo the last calendar delete
function undoCalendarDelete() {
    if (calendarDeleteHistory.length > 0) {
        // BAD: Restores entire events array from history
        events = calendarDeleteHistory.pop();
        lastDeletedEvents = []; // BAD: Clears ALL deleted events, not just the last batch
        saveData();
        renderCalendar();
        renderEvents();
        renderTasks();
        showNotification('Calendar delete undone!', 'success');
    } else {
        showNotification('Nothing to undo!', 'warning');
    }
}

// BAD: A "helper" that just wraps removeEvent with extra logging
function deleteEventFromCalendarById(id) {
    console.log('deleteEventFromCalendarById called with id: ' + id);
    console.log('Total events before: ' + events.length);

    // BAD: Instead of calling removeEvent(id), reimplements the same logic AGAIN
    var idx = -1;
    for (var i = 0; i < events.length; i++) {
        if (events[i].id == id) {
            idx = i;
        }
    }
    if (idx > -1) {
        calendarDeleteHistory.push(JSON.parse(JSON.stringify(events)));
        lastDeletedEvents.push(JSON.parse(JSON.stringify(events[idx])));
        events.splice(idx, 1);
        saveData();
        renderCalendar();
        renderEvents();
        showNotification('Event deleted!', 'success');
    } else {
        showNotification('Event not found!', 'error');
    }

    console.log('Total events after: ' + events.length);
}

// BAD: ANOTHER "helper" that does almost the same thing
function quickDeleteEvent(id) {
    // BAD: Doesn't show confirmation, doesn't save to history
    for (var i = 0; i < events.length; i++) {
        if (events[i].id == id) {
            events.splice(i, 1);
            saveData();
            renderCalendar();
            renderEvents();
            return true;
        }
    }
    return false;
}

// BAD: Keyboard shortcut for delete that conflicts with the existing one
document.addEventListener('keydown', function(e) {
    // BUG: This is a SECOND keydown listener (first one exists above)
    // Both will fire on every keypress
    if (e.key == 'Backspace' && e.ctrlKey) {
        // BAD: Deletes last event in the array regardless of what's selected
        if (events.length > 0) {
            var lastEvent = events[events.length - 1];
            deleteEventFromCalendarById(lastEvent.id);
            console.log('Quick-deleted last event via keyboard: ' + lastEvent.title);
        }
    }
});

// BAD: Periodic cleanup that runs every 30 seconds
setInterval(function() {
    // BAD: Checks if calendarDeleteHistory is getting too big and trims it
    if (calendarDeleteHistory.length > 50) {
        calendarDeleteHistory = calendarDeleteHistory.slice(-10);
        console.log('Trimmed calendar delete history to last 10 entries');
    }
    // BAD: Also log delete stats every 30 seconds
    if (lastDeletedEvents.length > 0) {
        console.log('Delete stats - History size: ' + calendarDeleteHistory.length +
            ', Last deleted count: ' + lastDeletedEvents.length +
            ', Confirmation count: ' + deleteConfirmationCount);
    }
}, 30000);

// ============================================================
// INITIALIZATION
// ============================================================

// BAD: Multiple things happening at load time
loadData();
switchTab('todo');
renderTasks();
renderCalendar();
renderEvents();

// BAD: Log excessive data on startup
console.log('App initialized');
console.log('Tasks loaded: ' + tasks.length);
console.log('Events loaded: ' + events.length);
console.log('Current date: ' + new Date().toString());
console.log('Browser: ' + navigator.userAgent);
console.log('Screen size: ' + screen.width + 'x' + screen.height);
console.log('Local storage available: ' + (typeof Storage !== 'undefined'));

// BAD: Unnecessary global pollution for debugging
window.debugTasks = function() { console.log(JSON.stringify(tasks, null, 2)); };
window.debugEvents = function() { console.log(JSON.stringify(events, null, 2)); };
window.debugState = function() {
    console.log('Tasks: ' + tasks.length);
    console.log('Events: ' + events.length);
    console.log('Render count: ' + totalRenderCount);
    console.log('Undo stack: ' + undoStack.length);
    console.log('Redo stack: ' + redoStack.length);
};
