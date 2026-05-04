const API_BASE = '';

let incomeCategories = [];
let expenseCategories = [];
let incomeChart = null;
let expenseChart = null;

const colorPalette = {
    income: [
        '#10b981', '#059669', '#047857', '#065f46',
        '#34d399', '#6ee7b7', '#0d9488', '#14b8a6',
        '#2dd4bf', '#5eead4', '#059669', '#047857',
        '#065f46', '#064e3b', '#022c22'
    ],
    expense: [
        '#ef4444', '#f87171', '#dc2626', '#b91c1c',
        '#f97316', '#fb923c', '#ea580c', '#c2410c',
        '#eab308', '#facc15', '#ca8a04', '#a16207',
        '#64748b', '#475569', '#334155', '#1e293b'
    ]
};

function generateChartColors(type, count) {
    const baseColors = colorPalette[type];
    const colors = [];
    
    for (let i = 0; i < count; i++) {
        if (i < baseColors.length) {
            colors.push(baseColors[i]);
        } else {
            const hue = (i * 37) % 360;
            const saturation = type === 'income' ? 60 : 70;
            const lightness = 45 + (i % 5) * 8;
            colors.push(`hsl(${hue}, ${saturation}%, ${lightness}%)`);
        }
    }
    
    return colors;
}

async function fetchCategories() {
    try {
        const response = await fetch(`${API_BASE}/api/categories`);
        const data = await response.json();
        incomeCategories = data.income;
        expenseCategories = data.expense;
        updateCategorySelect();
    } catch (error) {
        console.error('获取分类失败:', error);
    }
}

function updateCategorySelect() {
    const typeSelect = document.getElementById('type');
    const categorySelect = document.getElementById('category');
    const editTypeSelect = document.getElementById('editType');
    const editCategorySelect = document.getElementById('editCategory');

    function updateSelect(type, select) {
        const categories = type === 'income' ? incomeCategories : expenseCategories;
        select.innerHTML = '<option value="">请选择分类</option>';
        categories.forEach(cat => {
            const option = document.createElement('option');
            option.value = cat;
            option.textContent = cat;
            select.appendChild(option);
        });
    }

    updateSelect(typeSelect.value, categorySelect);
    updateSelect(editTypeSelect.value, editCategorySelect);
}

async function fetchRecords() {
    try {
        const response = await fetch(`${API_BASE}/api/records`);
        const records = await response.json();
        renderRecords(records);
    } catch (error) {
        console.error('获取记录失败:', error);
    }
}

async function fetchMonthlyStats() {
    try {
        const response = await fetch(`${API_BASE}/api/statistics/monthly`);
        const stats = await response.json();
        updateStatsDisplay(stats);
        updateCharts(stats);
    } catch (error) {
        console.error('获取统计数据失败:', error);
    }
}

function updateStatsDisplay(stats) {
    document.getElementById('totalIncome').textContent = `¥${stats.total_income.toFixed(2)}`;
    document.getElementById('totalExpense').textContent = `¥${stats.total_expense.toFixed(2)}`;
    document.getElementById('totalBalance').textContent = `¥${stats.balance.toFixed(2)}`;
}

function updateCharts(stats) {
    const incomeCtx = document.getElementById('incomeChart').getContext('2d');
    const expenseCtx = document.getElementById('expenseChart').getContext('2d');

    if (incomeChart) incomeChart.destroy();
    if (expenseChart) expenseChart.destroy();

    const incomeLabels = Object.keys(stats.income_by_category);
    const incomeValues = Object.values(stats.income_by_category);
    const expenseLabels = Object.keys(stats.expense_by_category);
    const expenseValues = Object.values(stats.expense_by_category);

    if (incomeLabels.length > 0) {
        incomeChart = new Chart(incomeCtx, {
            type: 'doughnut',
            data: {
                labels: incomeLabels,
                datasets: [{
                    data: incomeValues,
                    backgroundColor: generateChartColors('income', incomeLabels.length),
                    borderWidth: 2,
                    borderColor: '#fff'
                }]
            },
            options: {
                responsive: true,
                plugins: {
                    legend: {
                        position: 'bottom'
                    },
                    tooltip: {
                        callbacks: {
                            label: function(context) {
                                const total = context.dataset.data.reduce((a, b) => a + b, 0);
                                const percentage = ((context.raw / total) * 100).toFixed(1);
                                return `${context.label}: ¥${context.raw.toFixed(2)} (${percentage}%)`;
                            }
                        }
                    }
                }
            }
        });
    }

    if (expenseLabels.length > 0) {
        expenseChart = new Chart(expenseCtx, {
            type: 'doughnut',
            data: {
                labels: expenseLabels,
                datasets: [{
                    data: expenseValues,
                    backgroundColor: generateChartColors('expense', expenseLabels.length),
                    borderWidth: 2,
                    borderColor: '#fff'
                }]
            },
            options: {
                responsive: true,
                plugins: {
                    legend: {
                        position: 'bottom'
                    },
                    tooltip: {
                        callbacks: {
                            label: function(context) {
                                const total = context.dataset.data.reduce((a, b) => a + b, 0);
                                const percentage = ((context.raw / total) * 100).toFixed(1);
                                return `${context.label}: ¥${context.raw.toFixed(2)} (${percentage}%)`;
                            }
                        }
                    }
                }
            }
        });
    }
}

function renderRecords(records) {
    const recordsList = document.getElementById('recordsList');
    
    if (records.length === 0) {
        recordsList.innerHTML = '<p class="empty-text">暂无记录</p>';
        return;
    }

    recordsList.innerHTML = records.map(record => `
        <div class="record-item ${record.type}">
            <div class="record-info">
                <span class="category">${record.category}</span>
                <span class="note">${record.note || '无备注'}</span>
            </div>
            <div class="record-right">
                <div>
                    <span class="record-amount ${record.type}">
                        ${record.type === 'income' ? '+' : '-'}¥${record.amount.toFixed(2)}
                    </span>
                </div>
                <span class="record-date">${record.date}</span>
                <div class="record-actions">
                    <button class="btn-edit" onclick="editRecord(${record.id})">编辑</button>
                    <button class="btn-delete" onclick="deleteRecord(${record.id})">删除</button>
                </div>
            </div>
        </div>
    `).join('');
}

async function addRecord(record) {
    try {
        const response = await fetch(`${API_BASE}/api/records`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(record)
        });

        if (response.ok) {
            return { success: true };
        } else {
            const data = await response.json();
            return { success: false, error: data.error };
        }
    } catch (error) {
        return { success: false, error: '网络错误' };
    }
}

async function updateRecord(id, record) {
    try {
        const response = await fetch(`${API_BASE}/api/records/${id}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(record)
        });

        if (response.ok) {
            return { success: true };
        } else {
            const data = await response.json();
            return { success: false, error: data.error };
        }
    } catch (error) {
        return { success: false, error: '网络错误' };
    }
}

async function deleteRecord(id) {
    if (!confirm('确定要删除这条记录吗？')) return;

    try {
        const response = await fetch(`${API_BASE}/api/records/${id}`, {
            method: 'DELETE'
        });

        if (response.ok) {
            await fetchRecords();
            await fetchMonthlyStats();
            notifyElectron();
        }
    } catch (error) {
        console.error('删除记录失败:', error);
    }
}

async function editRecord(id) {
    try {
        const response = await fetch(`${API_BASE}/api/records`);
        const records = await response.json();
        const record = records.find(r => r.id === id);

        if (record) {
            document.getElementById('editId').value = record.id;
            document.getElementById('editType').value = record.type;
            document.getElementById('editAmount').value = record.amount;
            document.getElementById('editDate').value = record.date;
            document.getElementById('editNote').value = record.note || '';
            
            updateCategorySelect();
            setTimeout(() => {
                document.getElementById('editCategory').value = record.category;
            }, 50);

            document.getElementById('editModal').classList.add('show');
        }
    } catch (error) {
        console.error('获取记录失败:', error);
    }
}

function notifyElectron() {
    if (typeof window !== 'undefined' && window.electronAPI) {
        window.electronAPI.recordUpdated();
    }
}

async function fetchBudgetStatus() {
    try {
        const response = await fetch(`${API_BASE}/api/budgets/status`);
        const data = await response.json();
        renderBudgetStatus(data);
        return data;
    } catch (error) {
        console.error('获取预算状态失败:', error);
        return null;
    }
}

async function fetchBudgets() {
    try {
        const response = await fetch(`${API_BASE}/api/budgets`);
        const data = await response.json();
        return data;
    } catch (error) {
        console.error('获取预算失败:', error);
        return [];
    }
}

function renderBudgetStatus(data) {
    const container = document.getElementById('budgetStatusList');
    
    if (!data || data.budgets.length === 0) {
        container.innerHTML = '<p class="empty-text">暂无预算设置，点击"设置预算"开始</p>';
        return;
    }
    
    container.innerHTML = data.budgets.map(budget => {
        const statusText = {
            'normal': '正常',
            'warning': '即将超支',
            'overage': '已超支'
        };
        
        const progressPercent = budget.budget > 0 ? Math.min(budget.percentage, 100) : 0;
        
        return `
            <div class="budget-item ${budget.status}">
                <div class="budget-header">
                    <span class="budget-category">${budget.category}</span>
                    <span class="budget-status ${budget.status}">${statusText[budget.status]}</span>
                </div>
                <div class="budget-progress-bar">
                    <div class="budget-progress-fill ${budget.status}" style="width: ${progressPercent}%"></div>
                </div>
                <div class="budget-info">
                    <span class="spent">已支出: ¥${budget.spent.toFixed(2)}</span>
                    <span class="remaining ${budget.status}">
                        ${budget.remaining > 0 ? `剩余: ¥${budget.remaining.toFixed(2)}` : `超支: ¥${Math.abs(budget.remaining).toFixed(2)}`}
                    </span>
                    <span>预算: ¥${budget.budget.toFixed(2)} (${budget.percentage}%)</span>
                </div>
            </div>
        `;
    }).join('');
}

async function openBudgetModal() {
    const budgets = await fetchBudgets();
    const budgetMap = {};
    budgets.forEach(b => budgetMap[b.category] = b.amount);
    
    const formList = document.getElementById('budgetFormList');
    
    formList.innerHTML = expenseCategories.map(cat => `
        <div class="budget-form-item">
            <label>${cat}</label>
            <input type="number" 
                   id="budget-${cat}" 
                   value="${budgetMap[cat] || ''}" 
                   placeholder="不设预算"
                   min="0"
                   step="0.01">
            <span class="budget-form-unit">元/月</span>
        </div>
    `).join('');
    
    document.getElementById('budgetModal').classList.add('show');
}

async function saveBudgets() {
    const inputs = document.querySelectorAll('#budgetFormList input');
    
    for (const input of inputs) {
        const category = input.id.replace('budget-', '');
        const value = parseFloat(input.value) || 0;
        
        if (value > 0) {
            try {
                await fetch(`${API_BASE}/api/budgets`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        category: category,
                        amount: value
                    })
                });
            } catch (error) {
                console.error('保存预算失败:', error);
            }
        } else {
            try {
                await fetch(`${API_BASE}/api/budgets/${encodeURIComponent(category)}`, {
                    method: 'DELETE'
                });
            } catch (error) {
                console.error('删除预算失败:', error);
            }
        }
    }
    
    document.getElementById('budgetModal').classList.remove('show');
    await fetchBudgetStatus();
    notifyElectron();
}

document.addEventListener('DOMContentLoaded', async () => {
    await fetchCategories();
    await fetchRecords();
    await fetchMonthlyStats();

    const today = new Date().toISOString().split('T')[0];
    document.getElementById('date').value = today;

    function setDateByDays(days) {
        const date = new Date();
        date.setDate(date.getDate() + days);
        const dateStr = date.toISOString().split('T')[0];
        document.getElementById('date').value = dateStr;
        
        document.querySelectorAll('.quick-date-btn').forEach(btn => {
            btn.classList.remove('active');
            if (parseInt(btn.dataset.days) === days) {
                btn.classList.add('active');
            }
        });
    }

    document.querySelectorAll('.quick-date-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const days = parseInt(btn.dataset.days);
            setDateByDays(days);
        });
    });

    const todayBtn = document.querySelector('.quick-date-btn[data-days="0"]');
    if (todayBtn) todayBtn.classList.add('active');

    document.getElementById('type').addEventListener('change', updateCategorySelect);
    document.getElementById('editType').addEventListener('change', function() {
        const editTypeSelect = this;
        const editCategorySelect = document.getElementById('editCategory');
        const categories = editTypeSelect.value === 'income' ? incomeCategories : expenseCategories;
        editCategorySelect.innerHTML = '<option value="">请选择分类</option>';
        categories.forEach(cat => {
            const option = document.createElement('option');
            option.value = cat;
            option.textContent = cat;
            editCategorySelect.appendChild(option);
        });
    });

    document.getElementById('recordForm').addEventListener('submit', async (e) => {
        e.preventDefault();

        const record = {
            amount: parseFloat(document.getElementById('amount').value),
            type: document.getElementById('type').value,
            category: document.getElementById('category').value,
            date: document.getElementById('date').value,
            note: document.getElementById('note').value
        };

        const result = await addRecord(record);
        if (result.success) {
            e.target.reset();
            document.getElementById('date').value = today;
            updateCategorySelect();
            await fetchRecords();
            await fetchMonthlyStats();
            notifyElectron();
        } else {
            alert(result.error || '添加失败');
        }
    });

    document.getElementById('editForm').addEventListener('submit', async (e) => {
        e.preventDefault();

        const id = parseInt(document.getElementById('editId').value);
        const record = {
            amount: parseFloat(document.getElementById('editAmount').value),
            type: document.getElementById('editType').value,
            category: document.getElementById('editCategory').value,
            date: document.getElementById('editDate').value,
            note: document.getElementById('editNote').value
        };

        const result = await updateRecord(id, record);
        if (result.success) {
            document.getElementById('editModal').classList.remove('show');
            await fetchRecords();
            await fetchMonthlyStats();
            notifyElectron();
        } else {
            alert(result.error || '更新失败');
        }
    });

    document.getElementById('cancelEdit').addEventListener('click', () => {
        document.getElementById('editModal').classList.remove('show');
    });

    document.getElementById('editModal').addEventListener('click', (e) => {
        if (e.target === document.getElementById('editModal')) {
            document.getElementById('editModal').classList.remove('show');
        }
    });

    await fetchBudgetStatus();

    const openBudgetBtn = document.getElementById('openBudgetModal');
    if (openBudgetBtn) {
        openBudgetBtn.addEventListener('click', openBudgetModal);
    }

    const saveBudgetBtn = document.getElementById('saveBudget');
    if (saveBudgetBtn) {
        saveBudgetBtn.addEventListener('click', saveBudgets);
    }

    const cancelBudgetBtn = document.getElementById('cancelBudget');
    if (cancelBudgetBtn) {
        cancelBudgetBtn.addEventListener('click', () => {
            document.getElementById('budgetModal').classList.remove('show');
        });
    }

    const budgetModal = document.getElementById('budgetModal');
    if (budgetModal) {
        budgetModal.addEventListener('click', (e) => {
            if (e.target === budgetModal) {
                budgetModal.classList.remove('show');
            }
        });
    }

    const originalAddRecord = addRecord;
    addRecord = async function(record) {
        const result = await originalAddRecord.call(this, record);
        if (result.success) {
            await fetchBudgetStatus();
        }
        return result;
    };
});
