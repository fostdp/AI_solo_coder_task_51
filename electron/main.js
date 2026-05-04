const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, globalShortcut, Notification } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const http = require('http');

let mainWindow = null;
let quickAddWindow = null;
let tray = null;
let flaskProcess = null;
let FLASK_PORT = 5000;
let lastBudgetStatus = 'normal';

const isDev = !app.isPackaged;

function createTrayIcon(amount, budgetStatus = 'normal') {
    const { createCanvas } = require('canvas');
    const size = 16;
    const canvas = createCanvas(size, size);
    const ctx = canvas.getContext('2d');

    const safeAmount = typeof amount === 'number' && !isNaN(amount) ? amount : 0;

    let bgColor;
    switch (budgetStatus) {
        case 'overage':
            bgColor = '#ef4444';
            break;
        case 'warning':
            bgColor = '#f59e0b';
            break;
        default:
            bgColor = safeAmount > 0 ? '#ef4444' : '#6366f1';
    }

    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'white';
    ctx.font = 'bold 10px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    let displayText;
    if (safeAmount >= 1000) {
        displayText = (safeAmount / 1000).toFixed(1) + 'k';
    } else if (safeAmount >= 100) {
        displayText = Math.floor(safeAmount).toString();
    } else {
        displayText = safeAmount.toFixed(0);
    }

    ctx.fillText(displayText, size / 2, size / 2);

    const buffer = canvas.toBuffer('image/png');
    return nativeImage.createFromBuffer(buffer);
}

function createDefaultTrayIcon() {
    const { createCanvas } = require('canvas');
    const size = 16;
    const canvas = createCanvas(size, size);
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#6366f1';
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'white';
    ctx.font = 'bold 10px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('记', size / 2, size / 2);

    const buffer = canvas.toBuffer('image/png');
    return nativeImage.createFromBuffer(buffer);
}

async function getTodayExpense() {
    return new Promise((resolve, reject) => {
        http.get(`http://localhost:${FLASK_PORT}/api/statistics/today`, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const json = JSON.parse(data);
                    resolve(typeof json.today_expense === 'number' ? json.today_expense : 0);
                } catch (e) {
                    resolve(0);
                }
            });
        }).on('error', () => resolve(0));
    });
}

async function getBudgetStatus() {
    return new Promise((resolve, reject) => {
        http.get(`http://localhost:${FLASK_PORT}/api/budgets/status`, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const json = JSON.parse(data);
                    resolve(json);
                } catch (e) {
                    resolve({ overall_status: 'normal', budgets: [] });
                }
            });
        }).on('error', () => resolve({ overall_status: 'normal', budgets: [] }));
    });
}

function showOverageNotification(overageBudgets) {
    if (overageBudgets.length === 0) return;

    const categoryNames = overageBudgets.map(b => b.category).join('、');
    
    if (Notification.isSupported()) {
        const notification = new Notification({
            title: '⚠️ 预算超支提醒',
            body: `以下分类已超支：${categoryNames}`,
            silent: false
        });
        notification.show();
    }
}

async function updateTrayIcon() {
    if (!tray) return;

    const [todayExpense, budgetStatus] = await Promise.all([
        getTodayExpense(),
        getBudgetStatus()
    ]);

    const safeExpense = typeof todayExpense === 'number' && !isNaN(todayExpense) ? todayExpense : 0;
    const currentBudgetStatus = budgetStatus.overall_status || 'normal';

    if (lastBudgetStatus !== 'overage' && currentBudgetStatus === 'overage') {
        const overageBudgets = budgetStatus.budgets.filter(b => b.status === 'overage');
        showOverageNotification(overageBudgets);
    }

    lastBudgetStatus = currentBudgetStatus;
    
    const icon = createTrayIcon(safeExpense, currentBudgetStatus);
    tray.setImage(icon);

    const statusText = {
        'normal': '预算正常',
        'warning': '部分分类即将超支',
        'overage': '部分分类已超支'
    };
    tray.setToolTip(`个人记账本\n今日支出: ¥${safeExpense.toFixed(2)}\n${statusText[currentBudgetStatus]}`);
}

function createTray() {
    const defaultIcon = createDefaultTrayIcon();
    tray = new Tray(defaultIcon);

    const contextMenu = Menu.buildFromTemplate([
        {
            label: '📝 快速记账 (Ctrl+Shift+N)',
            click: () => {
                showQuickAddWindow();
            }
        },
        { type: 'separator' },
        {
            label: '打开记账本',
            click: () => {
                if (mainWindow) {
                    if (mainWindow.isMinimized()) mainWindow.restore();
                    mainWindow.show();
                    mainWindow.focus();
                }
            }
        },
        {
            label: '刷新数据',
            click: async () => {
                await updateTrayIcon();
                if (mainWindow) {
                    mainWindow.webContents.reload();
                }
            }
        },
        { type: 'separator' },
        {
            label: '退出',
            click: () => {
                if (flaskProcess) {
                    flaskProcess.kill();
                }
                app.quit();
            }
        }
    ]);

    tray.setContextMenu(contextMenu);
    tray.setToolTip('个人记账本');

    tray.on('click', () => {
        if (mainWindow) {
            if (mainWindow.isVisible()) {
                mainWindow.hide();
            } else {
                mainWindow.show();
                mainWindow.focus();
            }
        }
    });

    updateTrayIcon();
}

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1200,
        height: 800,
        minWidth: 800,
        minHeight: 600,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false
        },
        title: '个人记账本',
        icon: createDefaultTrayIcon(),
        show: false
    });

    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
    });

    mainWindow.on('close', (e) => {
        e.preventDefault();
        mainWindow.hide();
    });

    const loadApp = () => {
        mainWindow.loadURL(`http://localhost:${FLASK_PORT}`);
    };

    checkFlaskServer(loadApp);
}

function showQuickAddWindow() {
    if (quickAddWindow) {
        if (quickAddWindow.isMinimized()) quickAddWindow.restore();
        quickAddWindow.show();
        quickAddWindow.focus();
        return;
    }

    quickAddWindow = new BrowserWindow({
        width: 400,
        height: 520,
        minWidth: 400,
        minHeight: 520,
        maxWidth: 400,
        maxHeight: 520,
        resizable: false,
        webPreferences: {
            preload: path.join(__dirname, 'preload-quick.js'),
            contextIsolation: true,
            nodeIntegration: false
        },
        title: '快速记账',
        icon: createDefaultTrayIcon(),
        alwaysOnTop: true,
        skipTaskbar: false,
        frame: true
    });

    quickAddWindow.loadFile(path.join(__dirname, 'quick-add.html'));

    quickAddWindow.on('close', () => {
        quickAddWindow = null;
    });

    quickAddWindow.once('ready-to-show', () => {
        quickAddWindow.show();
    });
}

function checkFlaskServer(callback, retries = 0) {
    const maxRetries = 30;
    
    http.get(`http://localhost:${FLASK_PORT}`, (res) => {
        if (res.statusCode === 200) {
            callback();
        } else {
            if (retries < maxRetries) {
                setTimeout(() => checkFlaskServer(callback, retries + 1), 500);
            }
        }
    }).on('error', () => {
        if (retries < maxRetries) {
            setTimeout(() => checkFlaskServer(callback, retries + 1), 500);
        }
    });
}

function startFlaskServer() {
    const pythonPath = isDev ? 'python' : path.join(process.resourcesPath, 'python', 'python.exe');
    const appPath = isDev ? path.join(__dirname, '..', 'app.py') : path.join(process.resourcesPath, 'app.py');

    flaskProcess = spawn(pythonPath, [appPath], {
        cwd: isDev ? path.join(__dirname, '..') : process.resourcesPath,
        env: {
            ...process.env,
            FLASK_APP: 'app.py',
            FLASK_ENV: 'production'
        },
        stdio: 'ignore'
    });

    flaskProcess.on('error', (err) => {
        console.error('Flask 启动失败:', err);
    });

    flaskProcess.on('exit', (code) => {
        console.log('Flask 进程退出, 代码:', code);
    });
}

app.whenReady().then(() => {
    startFlaskServer();
    createTray();
    
    setTimeout(() => {
        createWindow();
    }, 2000);

    globalShortcut.register('CommandOrControl+Shift+N', () => {
        showQuickAddWindow();
    });

    setInterval(updateTrayIcon, 60000);
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        if (flaskProcess) {
            flaskProcess.kill();
        }
        app.quit();
    }
});

app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
    }
});

app.on('before-quit', () => {
    globalShortcut.unregisterAll();
    if (flaskProcess) {
        flaskProcess.kill();
    }
});

ipcMain.on('record-updated', async () => {
    await updateTrayIcon();
});

ipcMain.on('quick-add-close', () => {
    if (quickAddWindow) {
        quickAddWindow.close();
    }
});

ipcMain.on('quick-add-success', async () => {
    await updateTrayIcon();
    if (mainWindow) {
        mainWindow.webContents.reload();
    }
});
