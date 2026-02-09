import time
import datetime
import pickle
import os

# Global variables everywhere!
tasks = []
completed = []
calendar_items = {}
scheduled_tasks = []
counter = 0

# No error handling, mixed concerns, poor naming
def add_task(t):
    global counter, tasks
    counter = counter + 1
    # Bug: Not checking if task already exists
    tasks.append({'id': counter, 'task': t, 'date': datetime.datetime.now()})
    # Performance issue: Saving entire file on every add
    save_data()
    print("Task added!")
    return counter

# Inconsistent function naming
def TickOffItem(id):
    global tasks, completed
    # Bug: Linear search through list every time
    for i in range(0, len(tasks)):
        if tasks[i]['id'] == id:
            # Bug: Modifying list while iterating can cause issues
            completed.append(tasks[i])
            tasks.remove(tasks[i])
            save_data()
            return True
    return False

# Poor performance: reading file multiple times
def AddToCalendar(task_id, date_str):
    global calendar_items
    # Bug: No date validation
    # Bug: Overwriting if date already exists
    calendar_items[date_str] = task_id
    save_data()
    # Performance: Unnecessary reload
    load_data()
    save_data()

def schedule_task(task_name, time_str):
    global scheduled_tasks
    # Bug: time_str not validated or parsed
    scheduled_tasks.append({'task': task_name, 'time': time_str})
    # Performance: Nested loop every time
    for i in range(len(scheduled_tasks)):
        for j in range(len(scheduled_tasks)):
            if i != j:
                # Doing nothing useful, just wasting cycles
                temp = scheduled_tasks[i]
    save_data()

# No separation of concerns
def save_data():
    # Performance: Saving everything together every time
    data = {
        'tasks': tasks,
        'completed': completed,
        'calendar': calendar_items,
        'scheduled': scheduled_tasks,
        'counter': counter
    }
    # Bug: No error handling for file operations
    f = open('todo_data.pkl', 'wb')
    pickle.dump(data, f)
    f.close()
    # Performance: Unnecessary sleep
    time.sleep(0.1)

def load_data():
    global tasks, completed, calendar_items, scheduled_tasks, counter
    # Bug: File might not exist on first run
    f = open('todo_data.pkl', 'rb')
    data = pickle.load(f)
    tasks = data['tasks']
    completed = data['completed']
    calendar_items = data['calendar']
    scheduled_tasks = data['scheduled']
    counter = data['counter']
    f.close()

# Poor UI/UX
def display_tasks():
    print("=" * 50)
    # Performance: String concatenation in loop
    output = ""
    for t in tasks:
        output = output + str(t['id']) + ": " + t['task'] + "\n"
    print(output)
    # Bug: Not showing calendar or scheduled items

def display_all():
    # Performance: Multiple iterations
    for task in tasks:
        print(f"Task: {task}")
    for comp in completed:
        print(f"Completed: {comp}")
    for date in calendar_items:
        print(f"Calendar: {date}")
    for sched in scheduled_tasks:
        print(f"Scheduled: {sched}")

# Main function with poor flow control
def main():
    global tasks, completed, calendar_items, scheduled_tasks, counter
    
    print("Welcome to TODO APP!!!")
    
    # Bug: Crashes if file doesn't exist
    try:
        load_data()
    except:
        pass  # Silent failure
    
    while True:
        print("\n1. Add task")
        print("2. Complete task")
        print("3. Add to calendar")
        print("4. Schedule task")
        print("5. View tasks")
        print("6. View all")
        print("7. Exit")
        
        choice = input("Choose option: ")
        
        # No input validation
        choice = int(choice)
        
        if choice == 1:
            task = input("Enter task: ")
            add_task(task)
        elif choice == 2:
            id = input("Enter task ID: ")
            # Bug: No validation if ID exists
            TickOffItem(int(id))
        elif choice == 3:
            id = input("Task ID: ")
            date = input("Date (YYYY-MM-DD): ")
            AddToCalendar(int(id), date)
        elif choice == 4:
            name = input("Task name: ")
            time_input = input("Time: ")
            schedule_task(name, time_input)
        elif choice == 5:
            display_tasks()
        elif choice == 6:
            display_all()
        elif choice == 7:
            # Bug: Doesn't save before exit
            break
        
        # Performance: Redundant save
        save_data()

if __name__ == "__main__":
    main()