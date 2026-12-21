/* =========================================
   MYTASKS — APPLICATION SCRIPT
   Updated and error-protected version
========================================= */


/* =========================================
   GLOBAL ELEMENTS AND VARIABLES
========================================= */

const screens = [...document.querySelectorAll('.screen')];

const taskList = document.getElementById('task-list');
const taskForm = document.getElementById('task-form');
const todayDate = document.getElementById('today-date');

let tasks = [];
let taskLists = [];
let supabaseClient = null;
let currentUser = null;
let cloudTaskIds = new Set();
let cloudListIds = new Set();
let currentListId = 'all';
let authMode = 'signin';
let editingListId = null;

let currentFilter = 'all';
let currentPeriod = 'week';
let pendingSignupEmail = '';

let selectedTaskId = null;
let editingTaskId = null;


/* =========================================
   SAFE ELEMENT HELPERS
========================================= */

function getElement(id) {
    return document.getElementById(id);
}

function setText(id, value) {
    const element = getElement(id);

    if (element) {
        element.textContent = value;
    }
}

function setWidth(id, value) {
    const element = getElement(id);

    if (element) {
        element.style.width = value;
    }
}

function setDisplay(id, value) {
    const element = getElement(id);

    if (element) {
        element.style.display = value;
    }
}

function addClick(id, callback) {
    const element = getElement(id);

    if (element) {
        element.addEventListener('click', callback);
    }
}

function addSubmit(id, callback) {
    const element = getElement(id);

    if (element) {
        element.addEventListener('submit', callback);
    }
}


/* =========================================
   STORAGE
========================================= */

async function saveTasks() {
    if (!supabaseClient || !currentUser) throw new Error('Sign in is required to save tasks.');
    const rows = tasks.map(task => ({
        id: task.id, list_id: task.listId, title: task.title, due_date: task.dueDate || null,
        note: task.note || '', priority: task.priority || 'Medium', status: task.status || 'todo',
        created_at: task.createdAt || new Date().toISOString()
    }));
    if (rows.length) {
        const { error } = await supabaseClient.from('tasks').upsert(rows, { onConflict: 'id' });
        if (error) throw error;
    }
    const removed = [...cloudTaskIds].filter(id => !tasks.some(task => task.id === id));
    if (removed.length) {
        const { error } = await supabaseClient.from('tasks').delete().in('id', removed);
        if (error) throw error;
    }
    cloudTaskIds = new Set(tasks.map(task => task.id));
}

async function saveLists() {
    if (!supabaseClient || !currentUser) throw new Error('Sign in is required to save lists.');
    const rows = taskLists.map(list => ({ id: list.id, name: list.name, created_at: list.createdAt || new Date().toISOString() }));
    if (rows.length) {
        const { error } = await supabaseClient.from('lists').upsert(rows, { onConflict: 'id' });
        if (error) throw error;
    }
    const removed = [...cloudListIds].filter(id => !taskLists.some(list => list.id === id));
    if (removed.length) {
        const { error } = await supabaseClient.from('lists').delete().in('id', removed);
        if (error) throw error;
    }
    cloudListIds = new Set(taskLists.map(list => list.id));
}

function newId() {
    return crypto.randomUUID();
}

function readLegacyData() {
    try {
        const oldLists = JSON.parse(localStorage.getItem('myTasksLists') || '[]');
        const oldTasks = JSON.parse(localStorage.getItem('myTasks') || '[]');
        return {
            lists: Array.isArray(oldLists) ? oldLists : [],
            tasks: Array.isArray(oldTasks) ? oldTasks : []
        };
    } catch { return { lists: [], tasks: [] }; }
}

async function loadAccountData() {
    if (!supabaseClient || !currentUser) return;
    const [listResult, taskResult] = await Promise.all([
        supabaseClient.from('lists').select('id,name,created_at').order('created_at'),
        supabaseClient.from('tasks').select('id,list_id,title,due_date,note,priority,status,created_at').order('created_at', { ascending: false })
    ]);
    if (listResult.error) throw listResult.error;
    if (taskResult.error) throw taskResult.error;

    const remoteLists = listResult.data || [];
    const remoteTasks = taskResult.data || [];
    if (!remoteLists.length && !remoteTasks.length) {
        const legacy = readLegacyData();
        const listIdMap = new Map();
        taskLists = (legacy.lists.length ? legacy.lists : [{ id: 'inbox', name: 'Inbox' }]).map(list => {
            const id = newId();
            listIdMap.set(String(list.id), id);
            return { id, name: String(list.name || 'Untitled list').trim().slice(0, 32) || 'Untitled list', createdAt: new Date().toISOString() };
        });
        const inbox = taskLists[0];
        tasks = legacy.tasks.map(task => ({
            id: newId(), listId: listIdMap.get(String(task.listId)) || inbox.id,
            title: String(task.title || 'Untitled task').slice(0, 80), dueDate: task.dueDate || '',
            note: String(task.note || '').slice(0, 500), priority: ['Low','Medium','High'].includes(task.priority) ? task.priority : 'Medium',
            status: ['todo','progress','done'].includes(task.status) ? task.status : 'todo',
            createdAt: task.createdAt || new Date().toISOString()
        }));
        await saveLists();
        if (tasks.length) await saveTasks();
    } else {
        taskLists = remoteLists.map(row => ({ id: row.id, name: row.name, createdAt: row.created_at }));
        tasks = remoteTasks.map(row => ({
            id: row.id, listId: row.list_id, title: row.title, dueDate: row.due_date || '',
            note: row.note || '', priority: row.priority, status: row.status, createdAt: row.created_at
        }));
        cloudListIds = new Set(taskLists.map(list => list.id));
        cloudTaskIds = new Set(tasks.map(task => task.id));
        if (!taskLists.length) {
            taskLists = [{ id: newId(), name: 'Inbox', createdAt: new Date().toISOString() }];
            await saveLists();
        }
    }
    if (!taskLists.length) taskLists = [{ id: newId(), name: 'Inbox', createdAt: new Date().toISOString() }];
    currentListId = 'all';
    renderLists(); renderTasks(); renderStatistics(); renderShareSummary(); renderProfile();
}

function renderSignedInUser(user) {
    const email = user?.email || 'Signed in';
    const name = user?.user_metadata?.full_name || user?.user_metadata?.name || email;
    document.querySelectorAll('[data-profile-name]').forEach(element => element.textContent = name);
    document.querySelectorAll('[data-profile-email]').forEach(element => element.textContent = email);
    document.querySelectorAll('[data-profile-initials]').forEach(element => element.textContent = (name.trim()[0] || 'U').toUpperCase());
    const profileEntryAvatar = getElement('profile-entry')?.querySelector('.profile-entry-avatar');
    if (profileEntryAvatar) profileEntryAvatar.textContent = (name.trim()[0] || 'U').toUpperCase();
}

async function activateSession(user) {
    if (user?.id && currentUser?.id === user.id) return;
    currentUser = user || null;
    const profileEntryAvatar = getElement('profile-entry')?.querySelector('.profile-entry-avatar');
    if (profileEntryAvatar) profileEntryAvatar.textContent = user
        ? ((user.user_metadata?.full_name || user.user_metadata?.name || user.email || 'U').trim()[0] || 'U').toUpperCase()
        : 'U';
    if (!currentUser) {
        tasks = []; taskLists = []; cloudTaskIds.clear(); cloudListIds.clear();
        renderTasks(); renderLists(); renderStatistics(); renderShareSummary();
        showScreen('auth', { history: 'replace' });
        document.body.classList.remove('auth-pending');
        return;
    }
    try {
        await loadAccountData();
        renderSignedInUser(currentUser);
        startNotificationChecks();
        const route = readAppRoute();
        const canRestoreDetails = route.screen === 'details' &&
            route.taskId !== null &&
            tasks.some(task => String(task.id) === String(route.taskId));
        if (canRestoreDetails) {
            selectedTaskId = route.taskId;
            renderTaskDetails(selectedTaskId);
            showScreen('details', { history: 'replace' });
        } else {
            selectedTaskId = null;
            const destination = getValidScreen(route.screen) &&
                route.screen !== 'auth' && route.screen !== 'details'
                ? route.screen
                : 'tasks';
            showScreen(destination, { history: 'replace' });
        }
        document.body.classList.remove('auth-pending');
    } catch (error) {
        console.error('Could not load your account data:', error);
        setText('auth-feedback', `Could not load your account data: ${error.message}`);
        showScreen('auth', { history: 'replace' });
        document.body.classList.remove('auth-pending');
    }
}

addClick('profile-entry', () => showScreen(currentUser ? 'account' : 'auth'));

function initializeCloudAuth() {
    const config = window.MYTASKS_SUPABASE_CONFIG;
    if (!window.supabase?.createClient || !config?.url || !config?.publishableKey || config.publishableKey.includes('REPLACE_ME')) {
        showScreen('auth', { history: 'replace' });
        document.body.classList.remove('auth-pending');
        setText('auth-feedback', 'Connect a Supabase project by copying supabase-config.example.js to supabase-config.js and adding the project URL and publishable key.');
        return;
    }
    supabaseClient = window.supabase.createClient(config.url, config.publishableKey);
    supabaseClient.auth.onAuthStateChange((event, session) => {
        if (event === 'PASSWORD_RECOVERY') {
            setTimeout(() => {
                void activateSession(session?.user || null).then(() => {
                    showScreen('reset-password', { history: 'replace' });
                });
            }, 0);
            return;
        }
        if ((session?.user?.id || null) !== (currentUser?.id || null)) {
            setTimeout(() => void activateSession(session?.user || null), 0);
        }
    });
    supabaseClient.auth.getSession().then(({ data, error }) => {
        if (error) throw error;
        return activateSession(data.session?.user || null);
    }).catch(error => {
        console.error('Could not initialize sign in:', error);
        setText('auth-feedback', `Could not connect to sign in: ${error.message}`);
        showScreen('auth', { history: 'replace' });
        document.body.classList.remove('auth-pending');
    });
}

function renderLists() {
           const footerSelect = getElement('list-footer-select');
    if (footerSelect) {
        footerSelect.innerHTML = '';
        const allOpt = document.createElement('option');
        allOpt.value = 'all';
        allOpt.textContent = 'All tasks';
        footerSelect.appendChild(allOpt);
        taskLists.forEach(list => {
            const opt = document.createElement('option');
            opt.value = list.id;
            opt.textContent = list.name;
            footerSelect.appendChild(opt);
        });
        footerSelect.value = currentListId || 'all';
    }
    const nav = getElement('task-lists');
    const select = getElement('task-list-select');
    const currentName = getElement('current-list-name');
    const menuToggle = getElement('list-menu-toggle');
    const desktopMenu = window.matchMedia('(min-width: 900px)').matches;
    if (menuToggle) menuToggle.hidden = desktopMenu;
    if (nav) nav.hidden = desktopMenu ? false : true;
    const activeList = taskLists.find(list => list.id === currentListId);
    const title = currentListId === 'all' ? 'All tasks' : (activeList?.name || 'All tasks');
    if (currentName) currentName.textContent = title;
    setText('tasks-heading', title);
    if (nav) {
        nav.innerHTML = '';
        [['all', 'All tasks'], ...taskLists.map(list => [list.id, list.name])].forEach(([id, name]) => {
            const row = document.createElement('div');
            row.className = 'task-list-row';
            const selectButton = document.createElement('button');
            selectButton.type = 'button';
            selectButton.className = `task-list-option ${currentListId === id ? 'active' : ''}`;
            selectButton.setAttribute('aria-current', currentListId === id ? 'true' : 'false');
            const label = document.createElement('span');
            label.className = 'task-list-option-name';
            label.textContent = name;
            const openCount = tasks.filter(task => (id === 'all' || task.listId === id) && task.status !== 'done').length;
            const count = document.createElement('span');
            count.className = 'open-count';
            count.textContent = String(openCount);
            count.setAttribute('aria-label', `${openCount} incomplete ${openCount === 1 ? 'task' : 'tasks'}`);
            selectButton.append(label, count);
            selectButton.addEventListener('click', () => {
                currentListId = id;
                if (!window.matchMedia('(min-width: 900px)').matches) {
                    closeListMenu();
                }
                renderLists(); renderTasks();
            });
            row.appendChild(selectButton);
            if (id !== 'all') {
                const actions = document.createElement('div');
                actions.className = 'task-list-actions';
                const rename = document.createElement('button');
                rename.type = 'button'; rename.className = 'list-action';
                rename.textContent = 'Rename'; rename.setAttribute('aria-label', `Rename ${name}`);
                rename.addEventListener('click', () => openEditListScreen(id));
                const remove = document.createElement('button');
                remove.type = 'button'; remove.className = 'list-action delete-list-action';
                remove.textContent = 'Delete'; remove.setAttribute('aria-label', `Delete ${name}`);
                remove.addEventListener('click', () => void deleteList(id));
                actions.append(rename, remove);
                row.appendChild(actions);
            }
            nav.appendChild(row);
        });
        const createButton = document.createElement('button');
        createButton.type = 'button';
        createButton.className = 'task-list-option create-list-menu-action';
        createButton.textContent = '+ New list';
        createButton.addEventListener('click', openCreateListScreen);
        nav.appendChild(createButton);
    }
    if (select) {
        const previous = select.value;
        select.innerHTML = '';
        taskLists.forEach(list => { const option = document.createElement('option'); option.value = list.id; option.textContent = list.name; select.appendChild(option); });
        if (taskLists.length) {
            select.value = taskLists.some(list => list.id === previous) ? previous : (currentListId === 'all' ? taskLists[0].id : currentListId);
        } else {
            select.value = '';
        }
    }
}

window.addEventListener('resize', () => renderLists());

addClick('list-menu-toggle', () => {
    const menu = getElement('task-lists');
    if (!menu) return;
    const open = menu.hidden;
    menu.hidden = !open;
    menu.classList.toggle('open', open);
    getElement('list-menu-toggle').setAttribute('aria-expanded', String(open));
});

function closeListMenu() {
    const menu = getElement('task-lists');
    if (menu) {
        menu.hidden = true;
        menu.classList.remove('open');
    }
    getElement('list-menu-toggle')?.setAttribute('aria-expanded', 'false');
}

document.addEventListener('click', event => {
    if (window.matchMedia('(min-width: 900px)').matches) return;
    const wrap = document.querySelector('.list-menu-wrap');
    if (wrap && !wrap.contains(event.target)) {
        closeListMenu();
    }
});

document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
        closeListMenu();
    }
});

function openCreateListScreen() {
    editingListId = null;
    getElement('list-form')?.reset();
    const menu = getElement('task-lists');
    if (menu && !window.matchMedia('(min-width: 900px)').matches) closeListMenu();
    setText('list-form-heading', 'Create a new list');
    setText('list-form-submit', 'Create list');
    showScreen('create-list');
    getElement('list-name')?.focus();
}

function openEditListScreen(id) {
    const list = taskLists.find(item => item.id === id);
    if (!list) return;
    editingListId = id;
    getElement('list-name').value = list.name;
    setText('list-form-heading', 'Rename list');
    setText('list-form-submit', 'Save changes');
    const menu = getElement('task-lists');
    if (menu && !window.matchMedia('(min-width: 900px)').matches) closeListMenu();
    showScreen('create-list');
    getElement('list-name')?.focus();
}

async function deleteList(id) {
    const list = taskLists.find(item => item.id === id);
    if (!list || !await showConfirmMessage('Delete list?', `Delete “${list.name}” and all its tasks? This cannot be undone.`)) return;
    try {
        const { error } = await supabaseClient.from('lists').delete().eq('id', id).select('id').single();
        if (error) throw error;
        taskLists = taskLists.filter(item => item.id !== id);
        tasks = tasks.filter(task => task.listId !== id);
        cloudListIds.delete(id);
        cloudTaskIds = new Set(tasks.map(task => task.id));
        if (currentListId === id) currentListId = 'all';
        renderLists(); renderTasks(); renderStatistics(); renderShareSummary();
    } catch (error) {
        showAuthMessage('Could not delete list', error.message);
    }
}

addSubmit('list-form', async event => {
    event.preventDefault();
    const input = getElement('list-name');
    const name = input?.value.trim();
    if (!name) { input?.focus(); return; }
    if (taskLists.some(list => list.id !== editingListId && list.name.toLowerCase() === name.toLowerCase())) {
        alert('A list with that name already exists.');
        input.focus();
        return;
    }
    if (editingListId) {
        const id = editingListId;
        try {
            const { data, error } = await supabaseClient.from('lists').update({ name }).eq('id', id).select('id,name,created_at').single();
            if (error) throw error;
            taskLists = taskLists.map(list => list.id === id ? { ...list, name: data.name } : list);
            renderLists(); renderTasks();
            editingListId = null;
            showScreen('tasks');
        } catch (error) {
            alert(`Could not rename this list: ${error.message}`);
        }
        return;
    }
    const id = newId();
    const previousListId = currentListId;
    taskLists.push({ id, name, createdAt: new Date().toISOString() });
    currentListId = id;
    try {
        await saveLists();
        renderLists(); renderTasks();
        showScreen('tasks');
    } catch (error) {
        taskLists = taskLists.filter(list => list.id !== id);
        currentListId = previousListId;
        renderLists();
        alert(`Could not save this list: ${error.message}`);
    }
});

addClick('list-back', () => showScreen('tasks'));
addClick('list-cancel', () => showScreen('tasks'));


/* =========================================
   DATE HELPERS
========================================= */

function formatDate(dateString, options = {}) {
    if (!dateString) {
        return 'No due date';
    }

    const date = new Date(`${dateString}T00:00:00`);

    if (Number.isNaN(date.getTime())) {
        return 'No due date';
    }

    return date.toLocaleDateString('en-US', {
        month: options.month || 'short',
        day: 'numeric',
        year: options.year || 'numeric'
    });
}


function setTodayDate() {
    if (!todayDate) return;

    todayDate.textContent = new Date().toLocaleDateString(
        'en-US',
        {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
            year: 'numeric'
        }
    );
}


/* =========================================
   SCREEN NAVIGATION
========================================= */

function getValidScreen(name) {
    return getElement(`${name}-screen`);
}


function showScreen(name, options = {}) {

    if (name !== 'auth' && !currentUser) name = 'auth';

    const validScreen = getValidScreen(name);

    if (!validScreen) {
        console.warn(`Screen "${name}" does not exist.`);
        return;
    }

    const historyMode = options.history || 'push';

    screens.forEach(screen => {
        screen.classList.toggle(
            'active',
            screen.id === `${name}-screen`
        );
    });


    /* Bottom navigation */

    const mainScreens = [
        'tasks',
        'stats',
        'share',
        'more'
    ];

    const bottomNav = document.querySelector('.bottom-nav');

    const addButton = getElement('open-add-task');
    const listMenu = document.querySelector('.list-menu-wrap');

    if (bottomNav) {
        bottomNav.style.display = mainScreens.includes(name)
            ? 'flex'
            : 'none';
    }

    if (addButton) {
        addButton.style.display = name === 'tasks'
            ? 'block'
            : 'none';
    }

    if (listMenu) listMenu.style.display = mainScreens.includes(name) ? 'block' : 'none';


    /* Navigation selection */

    const parentNav = [
        'account',
        'edit-profile',
        'appearance',
        'notifications',
        'privacy',
        'help',
        'about'
    ].includes(name)
        ? 'more'

        : [
        'add-task',
            'details',
            'create-list'
        ].includes(name)
            ? 'tasks'

            : name;


    document.querySelectorAll('.nav-item').forEach(button => {

        const selected = button.dataset.nav === parentNav;

        button.classList.toggle('selected', selected);

        if (selected) {
            button.setAttribute('aria-current', 'page');
        } else {
            button.removeAttribute('aria-current');
        }

    });


    /* Refresh screen content */

    if (name === 'stats') {
        renderStatistics();
    }

    if (name === 'share') {
        renderShareSummary();
    }

    if (name === 'account' || name === 'more') {
        renderProfile();
    }


    /* Browser history */

    if (historyMode !== 'none') {

        const state = {
            screen: name,
            taskId: name === 'details' ? selectedTaskId : null
        };

        const route = name === 'details' && selectedTaskId !== null
            ? `#details/${encodeURIComponent(selectedTaskId)}`
            : `#${name}`;

        try {

            if (historyMode === 'replace') {

                history.replaceState(
                    state,
                    '',
                    route
                );

            } else {

                history.pushState(
                    state,
                    '',
                    route
                );

            }

        } catch (error) {
            console.warn('Browser history unavailable:', error);
        }
    }


    /* Scroll to top */

    window.scrollTo({
        top: 0,
        behavior: 'instant'
    });

}


function readAppRoute() {
    const parts = decodeURIComponent(location.hash.replace(/^#/, '')).split('/');
    return {
        screen: parts[0] || 'tasks',
        taskId: parts[0] === 'details' && parts[1] ? parts[1] : null
    };
}


/* Browser back and forward */

window.addEventListener('popstate', event => {

    const route = readAppRoute();
    let name = event.state?.screen || route.screen;

    if (!getValidScreen(name)) {
        name = 'tasks';
    }

    selectedTaskId = event.state?.taskId ?? route.taskId ?? null;

    if (name === 'details' && selectedTaskId !== null) {
        renderTaskDetails(selectedTaskId);
    }

    showScreen(name, {
        history: 'none'
    });

});


/* =========================================
   TASK DISPLAY
========================================= */

function renderTasks() {

    if (!taskList) return;

    taskList.innerHTML = '';

    const visibleTasks = tasks.filter(task => {

        return (currentListId === 'all' || task.listId === currentListId) &&
            (currentFilter === 'all' || task.status === currentFilter);

    });


    if (!visibleTasks.length) {

        const empty = document.createElement('p');

        empty.className = 'empty-state';

        empty.textContent = currentFilter === 'all'
            ? 'No tasks yet. Add your first task to get started.'
            : 'No tasks in this category yet.';

        taskList.appendChild(empty);

        return;
    }


    visibleTasks.forEach(task => {

        const card = document.createElement('article');

        card.className = 'task-card';

        card.tabIndex = 0;

        card.setAttribute('role', 'button');

        card.setAttribute(
            'aria-label',
            `Open task: ${task.title}`
        );


        /* Open task details */

        card.addEventListener('click', () => {
            openTaskDetails(task.id);
        });


        card.addEventListener('keydown', event => {

            if (
                event.key === 'Enter' ||
                event.key === ' '
            ) {

                event.preventDefault();

                openTaskDetails(task.id);

            }

        });


        /* Checkbox */

        const checkbox = document.createElement('button');

        checkbox.type = 'button';

        checkbox.className =
            `task-checkbox ${
                task.status === 'done' ? 'checked' : ''
            }`;

        checkbox.setAttribute(
            'aria-label',
            task.status === 'done'
                ? 'Mark task as not done'
                : 'Mark task as done'
        );


            checkbox.addEventListener('click', async event => {

            event.stopPropagation();

            const previousStatus = task.status;
            task.status = task.status === 'done'
                ? 'todo'
                : 'done';

            try { await saveTasks(); } catch (error) {
                task.status = previousStatus;
                alert(`Could not save task: ${error.message}`);
            }

            renderTasks();
            renderLists();
            renderStatistics();
            renderShareSummary();

        });


        /* Task information */

        const info = document.createElement('div');

        info.className = 'task-info';


        const title = document.createElement('h2');

        title.textContent = task.title || 'Untitled task';


        if (task.status === 'done') {
            title.classList.add('task-completed-title');
        }


        const due = document.createElement('p');

        due.className = 'task-time';

        due.textContent = task.dueDate
            ? `Due ${formatDate(task.dueDate)}`
            : 'No due date';


        info.append(title, due);

        const listName = taskLists.find(list => list.id === task.listId)?.name || 'Inbox';
        const listLabel = document.createElement('span');
        listLabel.className = 'task-list-label'; listLabel.textContent = listName;
        info.appendChild(listLabel);


        /* Optional note */

        if (task.note) {

            const note = document.createElement('p');

            note.className = 'task-note';

            note.textContent = task.note;

            info.appendChild(note);

        }


        /* Priority */

        const priority = document.createElement('span');

        const priorityValue = task.priority || 'Medium';

        priority.className =
            `task-priority priority-${priorityValue.toLowerCase()}`;

        priority.textContent = priorityValue;


        card.append(
            checkbox,
            info,
            priority
        );

        taskList.appendChild(card);

    });

}


/* =========================================
   TASK FILTERS
========================================= */

function setFilter(filter) {

    currentFilter = filter;

    document.querySelectorAll('.filter').forEach(button => {

        const active = button.dataset.filter === filter;

        button.classList.toggle('active', active);

        button.setAttribute(
            'aria-pressed',
            String(active)
        );

    });

    renderTasks();

}


/* =========================================
   ADD AND EDIT TASKS
========================================= */

function resetTaskForm() {

    if (!taskForm) return;

    taskForm.reset();

    const medium = document.querySelector(
        'input[name="priority"][value="Medium"]'
    );

    if (medium) {
        medium.checked = true;
    }

    editingTaskId = null;

    setText('form-heading', 'Add a New Task');

    setText('save-button', 'Save Task');

}


function openAddTask() {

    resetTaskForm();

    showScreen('add-task');

    const title = getElement('task-title');

    if (title) {
        title.focus();
    }

}


function openTaskDetails(id) {

    selectedTaskId = id;

    renderTaskDetails(id);

    showScreen('details');

}


function renderTaskDetails(id) {

    const task = tasks.find(
        item => String(item.id) === String(id)
    );

    if (!task) {
        showScreen('tasks');
        return;
    }

    selectedTaskId = task.id;


    setText('details-title', task.title);

    setText(
        'details-priority',
        `${task.priority || 'Medium'} priority`
    );

    setText(
        'details-date',
        task.dueDate
            ? formatDate(task.dueDate)
            : 'No due date'
    );

    setText(
        'details-note',
        task.note || 'No notes added.'
    );

    setText(
        'details-status',
        statusLabel(task.status)
    );


    const indicator = getElement('status-indicator');

    if (indicator) {

        indicator.className =
            `status-indicator ${task.status || 'todo'}`;

    }


    setDisplay(
        'progress-action',
        task.status === 'progress' ? 'none' : 'flex'
    );

    setDisplay(
        'done-action',
        task.status === 'done' ? 'none' : 'flex'
    );

}


function statusLabel(status) {

    return status === 'done'
        ? 'Completed'

        : status === 'progress'
            ? 'In Progress'

            : 'To Do';

}


/* Update task status */

async function updateSelectedTask(status) {

    const task = tasks.find(
        item => String(item.id) === String(selectedTaskId)
    );

    if (!task) return;

    const previousStatus = task.status;
    task.status = status;

    try { await saveTasks(); } catch (error) { task.status = previousStatus; alert(`Could not save task: ${error.message}`); return; }

    renderTasks();
    renderLists();

    renderTaskDetails(task.id);

    renderStatistics();

    renderShareSummary();

}


/* Edit selected task */

function editSelectedTask() {

    const task = tasks.find(
        item => String(item.id) === String(selectedTaskId)
    );

    if (!task || !taskForm) return;

    editingTaskId = task.id;

    taskForm.reset();


    const title = getElement('task-title');

    const dueDate = getElement('task-due-date');

    const note = getElement('task-note');


    if (title) {
        title.value = task.title || '';
    }

    if (dueDate) {
        dueDate.value = task.dueDate || '';
    }

    if (note) {
        note.value = task.note || '';
    }


    const priority = document.querySelector(
        `input[name="priority"][value="${task.priority || 'Medium'}"]`
    );

    if (priority) {
        priority.checked = true;
    }

    const listSelect = getElement('task-list-select');
    if (listSelect) listSelect.value = task.listId || taskLists[0]?.id || 'inbox';


    setText('form-heading', 'Edit Task');

    setText('save-button', 'Save Changes');

    showScreen('add-task');

}


/* Save task */

if (taskForm) {

    taskForm.addEventListener('submit', async event => {

        event.preventDefault();


        const titleElement = getElement('task-title');

        const dueDateElement = getElement('task-due-date');

        const noteElement = getElement('task-note');
        const listSelect = getElement('task-list-select');


        if (!titleElement) return;


        const title = titleElement.value.trim();

        if (!title) {

            titleElement.focus();

            return;
        }


        const dueDate = dueDateElement
            ? dueDateElement.value
            : '';

        const note = noteElement
            ? noteElement.value.trim()
            : '';


        const priority = document.querySelector(
            'input[name="priority"]:checked'
        )?.value || 'Medium';

        const previousTasks = tasks.map(task => ({ ...task }));


        if (editingTaskId !== null) {

            const task = tasks.find(
                item => String(item.id) === String(editingTaskId)
            );

            if (task) {

                Object.assign(task, {
                    title,
                    dueDate,
                    note,
                    priority,
                    listId: listSelect?.value || 'inbox'
                });

            }

        } else {

            tasks.unshift({

                id: newId(),

                title,

                dueDate,

                note,

                priority,
                listId: listSelect?.value || taskLists[0]?.id || 'inbox',

                status: 'todo',

                createdAt: new Date().toISOString()

            });

        }


        try { await saveTasks(); } catch (error) {
            tasks = previousTasks;
            alert(`Could not save task: ${error.message}`);
            return;
        }

        resetTaskForm();

        setFilter('all');

        renderLists();
        renderTasks();

        renderStatistics();

        renderShareSummary();

        showScreen('tasks');

    });

}


/* =========================================
   STATISTICS — DATE FILTERING
========================================= */

function getPeriodStart(period, now) {

    const start = new Date(now);


    if (period === 'week') {

        const day = (now.getDay() + 6) % 7;

        start.setDate(now.getDate() - day);

        start.setHours(0, 0, 0, 0);


    } else if (period === 'month') {

        start.setDate(1);

        start.setHours(0, 0, 0, 0);


    } else {

        start.setMonth(0, 1);

        start.setHours(0, 0, 0, 0);

    }


    return start;

}


function getTaskCreationDate(task, now) {

    const date = new Date(
        task.createdAt || task.dueDate || now
    );

    return Number.isNaN(date.getTime())
        ? now
        : date;

}


/* =========================================
   STATISTICS — RENDERING
========================================= */

function renderStatistics() {

    const now = new Date();

    const start = getPeriodStart(currentPeriod, now);


    const periodTasks = tasks.filter(task => {

        const created = getTaskCreationDate(task, now);

        return created >= start && created <= now;

    });


    const total = periodTasks.length;


    const completed = periodTasks.filter(
        task => task.status === 'done'
    ).length;


    const inProgress = periodTasks.filter(
        task => task.status === 'progress'
    ).length;


    const pending = periodTasks.filter(
        task => task.status === 'todo' || !task.status
    ).length;


    const overdue = periodTasks.filter(task => {

        if (!task.dueDate || task.status === 'done') {
            return false;
        }

        return new Date(
            `${task.dueDate}T23:59:59`
        ) < now;

    }).length;


    const percentage = total
        ? Math.round((completed / total) * 100)
        : 0;


    updateStatisticsNumbers({

        total,

        completed,

        pending,

        overdue

    });


    updateStatisticsHero(
        percentage,
        total,
        completed
    );


    updateStatisticsBreakdown({

        total,

        completed,

        inProgress,

        pending

    });


    updateStatisticsInsight({

        total,

        completed,

        inProgress,

        pending,

        percentage

    });

}


/* =========================================
   STATISTICS — NUMBER CARDS
========================================= */

function updateStatisticsNumbers(data) {

    setText('total-tasks', data.total);

    setText('completed-tasks', data.completed);

    setText('pending-tasks', data.pending);

    setText('overdue-tasks', data.overdue);

}


/* =========================================
   STATISTICS — HERO CARD
========================================= */

function updateStatisticsHero(percentage, total, completed) {

    const ring = document.querySelector('.stats-ring');

    const progressRing = getElement('progress-ring');

    const percentageText = getElement('completion-percentage');

    const ringPercentage = getElement('ring-percentage');

    const message = getElement('stats-message');

    const insight = getElement('stats-insight-text');

    const miniProgress = getElement('stats-mini-progress');

    const progressLabel = getElement('stats-progress-label');

    const periodTitle = getElement('stats-period-title');


    const titles = {

        week: 'Your weekly progress',

        month: 'Your monthly progress',

        year: 'Your yearly progress'

    };


    if (periodTitle) {
        periodTitle.textContent = titles[currentPeriod] || titles.week;
    }


    if (percentageText) {
        percentageText.textContent = `${percentage}%`;
    }

    if (ringPercentage) {
        ringPercentage.textContent = `${percentage}%`;
    }


    /* Progress ring */

    const ringElement = ring || progressRing;

    if (ringElement) {

        const degrees = percentage * 3.6;

        ringElement.style.background = `
            conic-gradient(
                #ffffff ${degrees}deg,
                rgba(255,255,255,.2) ${degrees}deg
            )
        `;

        ringElement.style.setProperty(
            '--progress',
            `${percentage}%`
        );

    }


    /* Mini progress */

    if (miniProgress) {
        miniProgress.style.width = `${percentage}%`;
    }

    if (progressLabel) {
        progressLabel.textContent = `${percentage}%`;
    }


    /* Dynamic messages */

    let heading = '';

    let description = '';


    if (total === 0) {

        heading = 'A fresh start!';

        description =
            'You have no tasks in this period yet. Add a task and start building your productivity.';


    } else if (percentage === 100) {

        heading = 'Outstanding work!';

        description =
            'You have completed every task in this period. Keep that momentum going!';


    } else if (percentage >= 75) {

        heading = 'Amazing progress!';

        description =
            `You've completed ${completed} out of ${total} tasks. You're doing a great job staying on track.`;


    } else if (percentage >= 40) {

        heading = "You're making progress!";

        description =
            `You've finished ${completed} out of ${total} tasks. Keep working through your list.`;


    } else if (completed > 0) {

        heading = 'Keep moving forward!';

        description =
            `You've completed ${completed} task${completed === 1 ? '' : 's'} so far. Every completed task is progress.`;


    } else {

        heading = 'Time to get started!';

        description =
            'You have tasks waiting for you. Pick one and take the first step.';

    }


    if (message) {
        message.textContent = heading;
    }

    if (insight) {
        insight.textContent = description;
    }

}


/* =========================================
   STATISTICS — TASK BREAKDOWN
========================================= */

function updateStatisticsBreakdown(data) {

    const total = data.total;


    const donePercentage = total
        ? (data.completed / total) * 100
        : 0;


    const progressPercentage = total
        ? (data.inProgress / total) * 100
        : 0;


    const todoPercentage = total
        ? (data.pending / total) * 100
        : 0;


    setText(
        'breakdown-done-count',
        data.completed
    );

    setText(
        'breakdown-progress-count',
        data.inProgress
    );

    setText(
        'breakdown-todo-count',
        data.pending
    );


    setWidth(
        'breakdown-done-bar',
        `${donePercentage}%`
    );

    setWidth(
        'breakdown-progress-bar',
        `${progressPercentage}%`
    );

    setWidth(
        'breakdown-todo-bar',
        `${todoPercentage}%`
    );

}


/* =========================================
   STATISTICS — PRODUCTIVITY INSIGHT
========================================= */

function updateStatisticsInsight(data) {

    const tip = getElement('stats-tip-text');

    if (!tip) return;


    if (data.total === 0) {

        tip.textContent =
            'Start by adding a few tasks. Your productivity journey begins with one small step.';

        return;

    }


    if (data.percentage === 100) {

        tip.textContent =
            'You have completed all your tasks for this period. Take a moment to appreciate your progress!';

        return;

    }


    if (data.pending > data.completed) {

        tip.textContent =
            'Try focusing on one task at a time. Completing smaller tasks can help build momentum.';

        return;

    }


    if (data.inProgress > 0) {

        tip.textContent =
            `You have ${data.inProgress} task${data.inProgress === 1 ? '' : 's'} in progress. Focus on finishing what you've already started.`;

        return;

    }


    tip.textContent =
        "You're making progress. Stay consistent and keep moving forward.";

}


/* =========================================
   STATISTICS FILTER EVENTS
========================================= */

document.querySelectorAll('.stats-filter').forEach(button => {

    button.addEventListener('click', () => {

        const period = button.dataset.period;

        if (!['week', 'month', 'year'].includes(period)) {
            return;
        }

        currentPeriod = period;


        document.querySelectorAll('.stats-filter').forEach(item => {

            const active = item === button;

            item.classList.toggle('active', active);

            item.setAttribute(
                'aria-pressed',
                String(active)
            );

        });


        renderStatistics();

    });

});


/* =========================================
   SHARE SCREEN
========================================= */

function buildTaskSummary() {

    const total = tasks.length;


    const completed = tasks.filter(
        task => task.status === 'done'
    ).length;


    const inProgress = tasks.filter(
        task => task.status === 'progress'
    ).length;


    const pending = tasks.filter(
        task => task.status !== 'done' &&
            task.status !== 'progress'
    ).length;


    const lines = tasks.length

        ? tasks.map((task, index) => {

            const status = statusLabel(task.status);

            const due = task.dueDate
                ? ` — Due ${formatDate(task.dueDate)}`
                : '';

            const priority = task.priority
                ? ` — ${task.priority} priority`
                : '';

            return `${index + 1}. ${task.title} [${status}]${due}${priority}`;

        })

        : ['No tasks have been added yet.'];


    return [

        'MyTasks — Task overview',

        '',

        `Total tasks: ${total}`,

        `Completed: ${completed}`,

        `In progress: ${inProgress}`,

        `To do: ${pending}`,

        '',

        'MY TASKS',

        ...lines,

        '',

        'Shared from MyTasks.'

    ].join('\n');

}


/* Render share summary */

function renderShareSummary() {

    const total = tasks.length;


    const completed = tasks.filter(
        task => task.status === 'done'
    ).length;


    const pending = tasks.filter(
        task => task.status === 'todo' || !task.status
    ).length;


    const percentage = total
        ? Math.round((completed / total) * 100)
        : 0;


    setText('share-total', total);

    setText('share-completed', completed);

    setText('share-pending', pending);


    setWidth(
        'share-progress-bar',
        `${percentage}%`
    );


    setText(
        'share-progress-caption',

        total
            ? `${percentage}% of your tasks completed`
            : 'Add a few tasks to start tracking your progress.'

    );

}


/* Share feedback */

function showShareFeedback(message) {

    const feedback = getElement('share-feedback');

    if (!feedback) return;


    feedback.textContent = message;


    clearTimeout(showShareFeedback.timer);


    showShareFeedback.timer = setTimeout(() => {

        feedback.textContent = '';

    }, 3500);

}


/* Clipboard */

async function copyText(text) {

    if (
        navigator.clipboard &&
        window.isSecureContext
    ) {

        await navigator.clipboard.writeText(text);

        return;

    }


    const temporary = document.createElement('textarea');

    temporary.value = text;

    temporary.setAttribute('readonly', '');

    temporary.style.position = 'fixed';

    temporary.style.opacity = '0';

    document.body.appendChild(temporary);


    temporary.select();


    const copied = document.execCommand('copy');


    temporary.remove();


    if (!copied) {
        throw new Error('Clipboard unavailable');
    }

}


/* =========================================
   SHARE BUTTON EVENTS
========================================= */

addClick('share-native', async () => {

    const text = buildTaskSummary();


    if (navigator.share) {

        try {

            await navigator.share({

                title: 'MyTasks overview',

                text

            });

        } catch (error) {

            if (error.name !== 'AbortError') {

                showShareFeedback(
                    'Sharing could not be opened on this device.'
                );

            }

        }

    } else {

        try {

            await copyText(text);

            showShareFeedback(
                'Task summary copied. You can paste it into any app.'
            );

        } catch {

            showShareFeedback(
                'Could not copy the task summary. Try another sharing option.'
            );

        }

    }

});


addClick('share-email', () => {

    const subject = encodeURIComponent(
        'MyTasks — My task overview'
    );

    const body = encodeURIComponent(
        buildTaskSummary()
    );

    window.location.href =
        `mailto:?subject=${subject}&body=${body}`;

});


addClick('share-copy', async () => {

    try {

        await copyText(buildTaskSummary());

        showShareFeedback(
            'Your task summary has been copied.'
        );

    } catch {

        showShareFeedback(
            'Clipboard access is not available in this browser.'
        );

    }

});


addClick('share-app-link', async () => {

    try {

        await copyText(
            window.location.href.split('#')[0]
        );

        showShareFeedback(
            'MyTasks page link copied.'
        );

    } catch {

        showShareFeedback(
            'Could not copy the page link in this browser.'
        );

    }

});


/* =========================================
   PROFILE & SETTINGS
========================================= */

function getProfile() {

    try {

        return JSON.parse(
            localStorage.getItem('myTasksProfile') || '{}'
        );

    } catch {

        return {};

    }

}


function renderProfile() {

    const profile = getProfile();


    const name = currentUser
        ? (currentUser.user_metadata?.full_name || currentUser.user_metadata?.name || currentUser.email || 'Account')
        : (profile.name || 'Your Name');

    const email = currentUser?.email || profile.email || 'Set up your account';


    document.querySelectorAll('[data-profile-name]').forEach(element => {

        element.textContent = name;

    });


    document.querySelectorAll('[data-profile-email]').forEach(element => {

        element.textContent = email;

    });


    const initials = name === 'Your Name'

        ? 'U'

        : name.trim()
            .split(/\s+/)
            .slice(0, 2)
            .map(part => part[0])
            .join('')
            .toUpperCase();


    document.querySelectorAll('[data-profile-initials]').forEach(element => {

        element.textContent = initials || 'U';

    });

}


/* Populate profile form */

function populateProfileForm() {

    const profile = getProfile();


    const nameInput = getElement('profile-name-input');

    const emailInput = getElement('profile-email-input');


    if (nameInput) {
        nameInput.value = currentUser?.user_metadata?.full_name || currentUser?.user_metadata?.name || profile.name || '';
    }

    if (emailInput) {
        emailInput.value = currentUser?.email || profile.email || '';
    }

}


/* Save profile */

addSubmit('profile-form', async event => {

    event.preventDefault();


    const nameInput = getElement('profile-name-input');

    const emailInput = getElement('profile-email-input');


    const name = nameInput
        ? nameInput.value.trim()
        : '';


    if (!name) {

        if (nameInput) {
            nameInput.focus();
        }

        return;

    }


    if (!supabaseClient || !currentUser) return;
    const submit = getElement('profile-form')?.querySelector('[type="submit"]');
    if (submit) submit.disabled = true;
    try {
        const { data, error } = await supabaseClient.auth.updateUser({ data: { full_name: name } });
        if (error) throw error;
        currentUser = data.user || currentUser;
        localStorage.setItem('myTasksProfile', JSON.stringify({ name }));
        renderProfile();
        showScreen('account');
    } catch (error) {
        alert(`Could not save your profile: ${error.message}`);
    } finally {
        if (submit) submit.disabled = false;
    }

});


/* =========================================
   THEME SETTINGS
========================================= */

function applyTheme(theme) {

    const prefersDark = window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;


    const dark = theme === 'dark' ||
        (
            theme === 'system' &&
            prefersDark
        );


    document.body.dataset.theme = dark
        ? 'dark'
        : 'light';


    document.querySelectorAll('[data-theme-choice]').forEach(button => {

        button.classList.toggle(
            'active',
            button.dataset.themeChoice === theme
        );

    });

}


/* Theme selection */

document.querySelectorAll('[data-theme-choice]').forEach(button => {

    button.addEventListener('click', () => {

        const theme = button.dataset.themeChoice;

        if (!['light', 'dark', 'system'].includes(theme)) {
            return;
        }


        localStorage.setItem(
            'myTasksTheme',
            theme
        );


        applyTheme(theme);

    });

});


/* Load saved theme */

const savedTheme = localStorage.getItem('myTasksTheme') || 'system';

applyTheme(savedTheme);


/* Watch system theme changes */

if (window.matchMedia) {

    const colorScheme = window.matchMedia(
        '(prefers-color-scheme: dark)'
    );

    const handleThemeChange = () => {

        if (
            (localStorage.getItem('myTasksTheme') || 'system') === 'system'
        ) {

            applyTheme('system');

        }

    };


    if (colorScheme.addEventListener) {

        colorScheme.addEventListener(
            'change',
            handleThemeChange
        );

    } else if (colorScheme.addListener) {

        colorScheme.addListener(
            handleThemeChange
        );

    }

}


/* =========================================
   NOTIFICATION PREFERENCES
========================================= */

const savedSettings = (() => {

    try {

        return JSON.parse(
            localStorage.getItem('myTasksSettings') || '{}'
        );

    } catch {

        return {};

    }

})();


function localDateKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function notificationLog() {
    try { return JSON.parse(localStorage.getItem('myTasksNotificationLog') || '{}'); }
    catch { return {}; }
}

function sendNotificationOnce(key, title, body) {
    if (!currentUser || !('Notification' in window) || Notification.permission !== 'granted') return;
    const log = notificationLog();
    const scopedKey = `${currentUser.id}:${key}`;
    if (log[scopedKey]) return;
    try {
        new Notification(title, { body, tag: scopedKey });
        log[scopedKey] = Date.now();
        localStorage.setItem('myTasksNotificationLog', JSON.stringify(log));
    } catch (error) {
        const feedback = getElement('notifications-feedback');
        if (feedback) feedback.textContent = `Could not show a notification: ${error.message}`;
    }
}

function runNotificationChecks() {
    if (!currentUser || !('Notification' in window) || Notification.permission !== 'granted') return;
    const today = new Date();
    const todayKey = localDateKey(today);
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const tomorrowKey = localDateKey(tomorrow);
    const openTasks = tasks.filter(task => task.status !== 'done' && task.dueDate);

    if (savedSettings.taskReminders) {
        openTasks.filter(task => task.dueDate === todayKey).forEach(task => {
            sendNotificationOnce(`task-due:${todayKey}:${task.id}`, 'Task due today', task.title);
        });
    }

    if (savedSettings.dueDateAlerts) {
        openTasks.filter(task => task.dueDate === tomorrowKey).forEach(task => {
            sendNotificationOnce(`task-tomorrow:${todayKey}:${task.id}`, 'Task due tomorrow', task.title);
        });
    }

    if (savedSettings.dailySummary && today.getHours() >= 9) {
        const dueToday = openTasks.filter(task => task.dueDate === todayKey).length;
        const overdue = openTasks.filter(task => task.dueDate < todayKey).length;
        const otherOpen = tasks.filter(task => task.status !== 'done').length;
        const parts = [`${otherOpen} open ${otherOpen === 1 ? 'task' : 'tasks'}`];
        if (dueToday) parts.push(`${dueToday} due today`);
        if (overdue) parts.push(`${overdue} overdue`);
        sendNotificationOnce(`daily-summary:${todayKey}`, 'Your MyTasks daily summary', parts.join(' · '));
    }
}

let notificationCheckTimer = null;

function startNotificationChecks() {
    runNotificationChecks();
    if (notificationCheckTimer === null) {
        notificationCheckTimer = window.setInterval(runNotificationChecks, 60_000);
        window.addEventListener('focus', runNotificationChecks);
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) runNotificationChecks();
        });
    }
}


document.querySelectorAll('[data-setting]').forEach(input => {

    input.checked = Boolean(
        savedSettings[input.dataset.setting]
    );


    input.addEventListener('change', async () => {
        const key = input.dataset.setting;
        const feedback = getElement('notifications-feedback');
        if (input.checked) {
            if (!('Notification' in window)) {
                input.checked = false;
                if (feedback) feedback.textContent = 'This browser does not support notifications.';
                return;
            }
            let permission = Notification.permission;
            if (permission === 'default') permission = await Notification.requestPermission();
            if (permission !== 'granted') {
                input.checked = false;
                if (feedback) feedback.textContent = 'Allow notifications in your browser settings to turn on reminders.';
                return;
            }
            if (feedback) feedback.textContent = 'Notifications are allowed. Reminders run while MyTasks is open.';
        } else if (feedback) {
            feedback.textContent = 'Notification preference updated.';
        }
        savedSettings[key] = input.checked;
        localStorage.setItem('myTasksSettings', JSON.stringify(savedSettings));
        runNotificationChecks();
    });

});

if (Object.values(savedSettings).some(Boolean)) {
    const feedback = getElement('notifications-feedback');
    if (!('Notification' in window)) {
        if (feedback) feedback.textContent = 'This browser does not support notifications.';
    } else if (Notification.permission === 'denied') {
        if (feedback) feedback.textContent = 'Notifications are blocked for this site. Allow them in your browser site settings to receive reminders.';
    } else if (Notification.permission === 'default') {
        if (feedback) feedback.textContent = 'Allow browser notifications by turning a reminder off and on.';
    }
}


/* =========================================
   TASK SCREEN EVENTS
========================================= */

addClick('open-add-task', openAddTask);


addClick('back-button', () => {
    showScreen('tasks');
});


addClick('cancel-button', () => {

    const wasEditing = editingTaskId !== null;

    resetTaskForm();

    showScreen(
        wasEditing ? 'details' : 'tasks'
    );

});


addClick('details-back', () => {
    showScreen('tasks');
});


addClick('stats-back', () => {
    showScreen('tasks');
});


addClick('progress-action', () => {
    updateSelectedTask('progress');
});


addClick('done-action', () => {
    updateSelectedTask('done');
});


addClick('edit-action', editSelectedTask);


/* Delete selected task */

addClick('delete-action', async () => {

    const task = tasks.find(
        item => String(item.id) === String(selectedTaskId)
    );

    if (!task) return;


    if (!await showConfirmMessage('Delete task?', `Delete “${task.title}”? This cannot be undone.`)) {
        return;
    }


    const previousTasks = tasks;
    tasks = tasks.filter(
        item => String(item.id) !== String(selectedTaskId)
    );


    try { await saveTasks(); } catch (error) { tasks = previousTasks; showAuthMessage('Could not delete task', error.message); return; }


    selectedTaskId = null;


    renderTasks();
    renderLists();

    renderStatistics();

    renderShareSummary();


    showScreen('tasks');

});


/* =========================================
   NAVIGATION EVENTS
========================================= */


/* Task filters */

document.querySelectorAll('.filter').forEach(button => {

    button.addEventListener('click', () => {

        setFilter(button.dataset.filter);

    });

});


/* Main navigation */

document.querySelectorAll('.nav-item').forEach(button => {

    button.addEventListener('click', () => {

        showScreen(button.dataset.nav);

    });

});


/* Open screens */

document.querySelectorAll('[data-open]').forEach(button => {

    button.addEventListener('click', () => {

        const name = button.dataset.open;


        if (name === 'edit-profile') {
            populateProfileForm();
        }


        showScreen(name);

    });

});


/* Back navigation */

document.querySelectorAll('[data-back]').forEach(button => {

    button.addEventListener('click', () => {

        showScreen(button.dataset.back);

    });

});


/* =========================================
   PRIVACY ACTIONS
========================================= */

addClick('clear-history', async () => {

    if (!await showConfirmMessage('Clear task history?', 'Permanently delete all saved tasks? Your lists will remain.')) {
        return;
    }


    const previousTasks = tasks;
    tasks = [];

    selectedTaskId = null;

    try { await saveTasks(); } catch (error) { tasks = previousTasks; showAuthMessage('Could not clear tasks', error.message); return; }


    renderTasks();
    renderLists();

    renderStatistics();

    renderShareSummary();


    showScreen('tasks');

});


/* Clear cloud data */

addClick('delete-account', async () => {
    if (!currentUser || !supabaseClient) return;
    if (!await showConfirmMessage('Delete all lists and tasks?', 'This permanently deletes every list and task in your account. Your sign-in account will remain active.')) return;
    const button = getElement('delete-account');
    if (button) button.disabled = true;
    try {
        const { error: taskError } = await supabaseClient.from('tasks').delete().eq('user_id', currentUser.id);
        if (taskError) throw taskError;
        const { error: listError } = await supabaseClient.from('lists').delete().eq('user_id', currentUser.id);
        if (listError) throw listError;
        tasks = [];
        taskLists = [];
        cloudTaskIds.clear();
        cloudListIds.clear();
        currentListId = 'all';
        selectedTaskId = null;
        renderLists();
        renderTasks();
        renderStatistics();
        renderShareSummary();
        showScreen('tasks');
    } catch (error) {
        showAuthMessage('Could not delete lists and tasks', error.message);
    } finally {
        if (button) button.disabled = false;
    }
});


/* Send password reset email */

addClick('change-password', async () => {
    const feedback = getElement('account-feedback');
    if (!currentUser?.email || !supabaseClient) {
        if (feedback) feedback.textContent = 'A sign-in email is not available for this account.';
        return;
    }
    if (feedback) feedback.textContent = 'Sending a password reset link…';
    const { error } = await supabaseClient.auth.resetPasswordForEmail(currentUser.email, {
        redirectTo: `${window.location.origin}${window.location.pathname}`
    });
    if (feedback) feedback.textContent = error
        ? `Could not send the reset link: ${error.message}`
        : `Password reset link sent to ${currentUser.email}.`;
});

addSubmit('password-reset-form', async event => {
    event.preventDefault();
    const password = getElement('new-password')?.value || '';
    const confirmation = getElement('confirm-new-password')?.value || '';
    if (password.length < 8) {
        setText('password-reset-feedback', 'Use at least 8 characters.');
        return;
    }
    if (password !== confirmation) {
        setText('password-reset-feedback', 'The passwords do not match.');
        getElement('confirm-new-password')?.focus();
        return;
    }
    const submit = getElement('password-reset-form')?.querySelector('[type="submit"]');
    if (submit) submit.disabled = true;
    setText('password-reset-feedback', 'Saving your password…');
    try {
        const { error } = await supabaseClient.auth.updateUser({ password });
        if (error) throw error;
        getElement('password-reset-form')?.reset();
        showScreen('tasks', { history: 'replace' });
        showAuthMessage('Password updated', 'Your password is saved. Returning to your task home screen…');
        window.setTimeout(closeAuthMessage, 1800);
    } catch (error) {
        setText('password-reset-feedback', `Could not update your password: ${error.message}`);
    } finally {
        if (submit) submit.disabled = false;
    }
});


function updateAuthMode() {
    const signingIn = authMode === 'signin';
    setText('auth-heading', signingIn ? 'Welcome back' : 'Create your account');
    setText('auth-submit', signingIn ? 'Sign in' : 'Create account');
    setText('auth-switch-label', signingIn ? 'New to MyTasks?' : 'Already have an account?');
    setText('auth-switch', signingIn ? 'Create an account' : 'Sign in');
    const password = getElement('auth-password');
    if (password) password.autocomplete = signingIn ? 'current-password' : 'new-password';
    const forgot = getElement('forgot-password');
    if (forgot) forgot.hidden = !signingIn;
    setText('auth-feedback', '');
}

addClick('auth-switch', () => { authMode = authMode === 'signin' ? 'signup' : 'signin'; updateAuthMode(); });

let pendingConfirmResolve = null;

function resetAppMessageActions() {
    const okay = getElement('app-message-okay');
    const actions = getElement('app-message-confirm-actions');
    if (okay) okay.hidden = false;
    if (actions) actions.hidden = true;
}

function finishConfirmMessage(confirmed) {
    const modal = getElement('app-message-modal');
    if (modal) modal.hidden = true;
    resetAppMessageActions();
    const resolve = pendingConfirmResolve;
    pendingConfirmResolve = null;
    resolve?.(confirmed);
}

function showConfirmMessage(title, message, confirmLabel = 'Delete') {
    return new Promise(resolve => {
        if (!getElement('app-message-modal')) {
            resolve(false);
            return;
        }
        if (pendingConfirmResolve) finishConfirmMessage(false);
        pendingConfirmResolve = resolve;
        setText('app-message-heading', title);
        setText('app-message-copy', message);
        setText('app-message-confirm', confirmLabel);
        if (getElement('app-message-okay')) getElement('app-message-okay').hidden = true;
        if (getElement('app-message-confirm-actions')) getElement('app-message-confirm-actions').hidden = false;
        getElement('app-message-modal').hidden = false;
        getElement('app-message-confirm')?.focus();
    });
}

function showAuthMessage(title, message) {
    if (pendingConfirmResolve) finishConfirmMessage(false);
    resetAppMessageActions();
    setText('auth-feedback', '');
    setText('app-message-heading', title);
    setText('app-message-copy', message);
    const modal = getElement('app-message-modal');
    if (modal) modal.hidden = false;
    getElement('app-message-okay')?.focus();
}

function explainAuthEmailError(error) {
    const code = String(error?.code || '').toLowerCase();
    const message = String(error?.message || 'Please try again later.');
    if (code === 'email_address_not_authorized' || /email address.*not authorized/i.test(message)) {
        return 'Supabase is blocking this address because the project is using its limited test email service. Public sign-ups need custom SMTP configured in Supabase under Authentication → SMTP Settings. No code was sent.';
    }
    if (code === 'over_email_send_rate_limit' || /rate limit/i.test(message)) {
        return 'Supabase has temporarily limited email delivery. Please wait before requesting another code. For reliable public sign-ups, the project needs a custom SMTP provider configured in Supabase.';
    }
    return message;
}

function closeAuthMessage() {
    if (pendingConfirmResolve) {
        finishConfirmMessage(false);
        return;
    }
    const modal = getElement('app-message-modal');
    if (modal) modal.hidden = true;
}

addClick('app-message-close', closeAuthMessage);
addClick('app-message-okay', closeAuthMessage);
addClick('app-message-cancel', closeAuthMessage);
addClick('app-message-confirm', () => finishConfirmMessage(true));

addClick('forgot-password', async () => {
    const emailInput = getElement('auth-email');
    const email = emailInput?.value.trim() || '';
    if (!email || emailInput?.validity.typeMismatch) {
        showAuthMessage('Enter your email address', 'Type the email address for your MyTasks account, then select Forgot password again.');
        emailInput?.focus();
        return;
    }
    if (!supabaseClient) {
        showAuthMessage('Password reset unavailable', 'MyTasks cannot connect to account services right now. Please try again later.');
        return;
    }
    const button = getElement('forgot-password');
    if (button) button.disabled = true;
    showAuthMessage('Sending reset link', 'Please wait while we send a password reset email.');
    try {
        const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
            redirectTo: `${window.location.origin}${window.location.pathname}`
        });
        if (error) throw error;
        showAuthMessage('Check your email', `If an account uses ${email}, a password reset link has been sent. Check your inbox and spam folder.`);
    } catch (error) {
        showAuthMessage('Could not send reset link', error.message);
    } finally {
        if (button) button.disabled = false;
    }
});

function openSignupVerification(email) {
    pendingSignupEmail = email;
    setText('auth-feedback', '');
    getElement('verification-form')?.reset();
    setText('verification-email', email);
    setText('verification-feedback', '');
    const modal = getElement('signup-verification-modal');
    if (modal) modal.hidden = false;
    getElement('verification-code')?.focus();
}

function closeSignupVerification() {
    const modal = getElement('signup-verification-modal');
    if (modal) modal.hidden = true;
    pendingSignupEmail = '';
}

addClick('verification-close', closeSignupVerification);

addSubmit('verification-form', async event => {
    event.preventDefault();
    const token = getElement('verification-code')?.value.trim() || '';
    if (!pendingSignupEmail || !supabaseClient || !/^\d{6}$/.test(token)) {
        setText('verification-feedback', 'Enter the 6-digit code from your email.');
        return;
    }
    const submit = getElement('verification-submit');
    if (submit) submit.disabled = true;
    setText('verification-feedback', 'Checking your code…');
    try {
        const { data, error } = await supabaseClient.auth.verifyOtp({
            email: pendingSignupEmail,
            token,
            type: 'email'
        });
        if (error) throw error;
        setText('verification-feedback', 'Email confirmed. Opening your tasks…');
        if (data.user) await activateSession(data.user);
        closeSignupVerification();
    } catch (error) {
        setText('verification-feedback', `That code could not be verified: ${error.message}`);
    } finally {
        if (submit) submit.disabled = false;
    }
});

addClick('verification-resend', async () => {
    if (!pendingSignupEmail || !supabaseClient) return;
    const resend = getElement('verification-resend');
    if (resend) resend.disabled = true;
    setText('verification-feedback', 'Sending another code…');
    try {
        const { error } = await supabaseClient.auth.resend({ type: 'signup', email: pendingSignupEmail });
        if (error) throw error;
        setText('verification-feedback', 'A new code is on its way. Check your inbox and spam folder.');
    } catch (error) {
        setText('verification-feedback', `Could not resend the code: ${explainAuthEmailError(error)}`);
    } finally {
        if (resend) resend.disabled = false;
    }
});

document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !getElement('signup-verification-modal')?.hidden) {
        closeSignupVerification();
    }
    if (event.key === 'Escape' && !getElement('app-message-modal')?.hidden) {
        closeAuthMessage();
    }
});

addClick('toggle-auth-password', () => {
    const password = getElement('auth-password');
    const toggle = getElement('toggle-auth-password');
    if (!password || !toggle) return;
    const visible = password.type === 'password';
    password.type = visible ? 'text' : 'password';
    toggle.setAttribute('aria-pressed', String(visible));
    toggle.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
    toggle.title = visible ? 'Hide password' : 'Show password';
});

document.querySelectorAll('[data-provider]').forEach(button => {
    button.addEventListener('click', async () => {
        if (!supabaseClient) {
            showAuthMessage('Sign-in unavailable', 'MyTasks cannot connect to account services right now. Please try again later.');
            return;
        }
        try {
            const { error } = await supabaseClient.auth.signInWithOAuth({
                provider: button.dataset.provider.toLowerCase(),
                options: { redirectTo: `${window.location.origin}${window.location.pathname}` }
            });
            if (error) showAuthMessage(`Could not continue with ${button.dataset.provider}`, error.message);
        } catch (error) {
            showAuthMessage(`Could not continue with ${button.dataset.provider}`, error.message);
        }
    });
});

addSubmit('auth-form', async event => {
    event.preventDefault();
    const emailInput = getElement('auth-email');
    const email = emailInput?.value.trim() || '';
    const password = getElement('auth-password')?.value || '';
    const signingUp = authMode === 'signup';
    if (!email || !password || emailInput?.validity.typeMismatch) {
        showAuthMessage('Check your sign-in details', !email
            ? 'Enter your email address to continue.'
            : !password
                ? 'Enter your password to continue.'
                : 'Enter a valid email address to continue.');
        return;
    }
    if (signingUp && password.length < 8) {
        showAuthMessage('Choose a longer password', 'Use at least 8 characters for your new account password.');
        return;
    }
    if (!supabaseClient) {
        showAuthMessage('Sign-in unavailable', 'MyTasks cannot connect to account services right now. Please try again later.');
        return;
    }
    const submit = getElement('auth-submit');
    if (submit) submit.disabled = true;
    setText('auth-feedback', signingUp ? 'Creating your account…' : 'Signing in…');
    try {
        const result = signingUp
            ? await supabaseClient.auth.signUp({ email, password, options: { emailRedirectTo: `${window.location.origin}${window.location.pathname}` } })
            : await supabaseClient.auth.signInWithPassword({ email, password });
        if (result.error) {
            const needsVerification = !signingUp && (
                result.error.code === 'email_not_confirmed' || /email not confirmed/i.test(result.error.message)
            );
            if (needsVerification) openSignupVerification(email);
            if (!needsVerification) showAuthMessage(signingUp ? 'Could not create account' : 'Could not sign in', `${signingUp ? explainAuthEmailError(result.error) : result.error.message}${signingUp ? '' : ' Check your email and password, or use “Forgot password?” if you need to reset it.'}`);
        } else if (signingUp && !result.data.session) {
            if (result.data.user?.identities?.length === 0) {
                showAuthMessage('Account may already exist', 'Try signing in with this email, or use Forgot password to get a reset link.');
            } else {
                openSignupVerification(email);
            }
        }
    } catch (error) {
        showAuthMessage(signingUp ? 'Could not create account' : 'Could not sign in', signingUp ? explainAuthEmailError(error) : error.message);
    } finally {
        if (submit) submit.disabled = false;
    }
});


/* =========================================
   INITIALISE APPLICATION
========================================= */

function initialiseApp() {

    setTodayDate();

    renderTasks();
    renderLists();

    renderStatistics();

    renderShareSummary();

    renderProfile();


    // Preserve the OAuth callback fragment until Supabase reads it during client initialization.
    showScreen('auth', { history: 'none' });
    initializeCloudAuth();

}
/* =========================================
   FOOTER LIST CONTROLS
========================================= */

document.getElementById('list-footer-select')?.addEventListener('change', (event) => {
    currentListId = event.target.value || 'all';
    renderLists();
    renderTasks();
});

addClick('footer-new-list-btn', openCreateListScreen);

addClick('footer-delete-list-btn', () => {
    if (currentListId === 'all') {
        alert('Please select a specific list first to delete it.');
        return;
    }
    void deleteList(currentListId);
});


/* =========================================
   SIGN OUT CONFIRMATION MODAL
========================================= */

function openSignoutConfirm() {
    const modal = getElement('signout-confirm-modal');
    if (modal) modal.hidden = false;
    getElement('signout-confirm-yes')?.focus();
}

function closeSignoutConfirm() {
    const modal = getElement('signout-confirm-modal');
    if (modal) modal.hidden = true;
}

async function performSignOut() {
    if (!supabaseClient) return;
    closeSignoutConfirm();
    const { error } = await supabaseClient.auth.signOut();
    if (error) alert(`Could not sign out: ${error.message}`);
}

addClick('signout-confirm-close', closeSignoutConfirm);
addClick('signout-confirm-cancel', closeSignoutConfirm);
addClick('signout-confirm-yes', performSignOut);

/* Both Sign Out buttons open the confirmation modal */
addClick('sign-out', () => {
    openSignoutConfirm();
});

addClick('sign-out-front', () => {
    openSignoutConfirm();
});

/* Close modal on Escape */
document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !getElement('signout-confirm-modal')?.hidden) {
        closeSignoutConfirm();
    }
});


/* Start application */

initialiseApp();
