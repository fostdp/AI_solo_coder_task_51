import sqlite3
from datetime import datetime, date
from flask import Flask, render_template, request, jsonify, g
from flask_cors import CORS

app = Flask(__name__)
CORS(app)

DATABASE = 'account_book.db'

INCOME_CATEGORIES = ['工资', '奖金', '投资收益', '兼职', '礼金', '其他收入']
EXPENSE_CATEGORIES = ['餐饮', '交通', '购物', '娱乐', '住房', '医疗', '教育', '其他支出']

def get_db():
    db = getattr(g, '_database', None)
    if db is None:
        db = g._database = sqlite3.connect(DATABASE)
        db.row_factory = sqlite3.Row
    return db

@app.teardown_appcontext
def close_connection(exception):
    db = getattr(g, '_database', None)
    if db is not None:
        db.close()

def init_db():
    db = sqlite3.connect(DATABASE)
    cursor = db.cursor()
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            amount REAL NOT NULL,
            type TEXT NOT NULL,
            category TEXT NOT NULL,
            date TEXT NOT NULL,
            note TEXT,
            created_at TEXT NOT NULL
        )
    ''')
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS budgets (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            category TEXT NOT NULL UNIQUE,
            amount REAL NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL
        )
    ''')
    db.commit()
    db.close()

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/records', methods=['GET'])
def get_records():
    db = get_db()
    cursor = db.cursor()
    cursor.execute('SELECT * FROM records ORDER BY date DESC, id DESC')
    rows = cursor.fetchall()
    records = []
    for row in rows:
        records.append({
            'id': row['id'],
            'amount': row['amount'],
            'type': row['type'],
            'category': row['category'],
            'date': row['date'],
            'note': row['note']
        })
    return jsonify(records)

@app.route('/api/records', methods=['POST'])
def add_record():
    data = request.get_json()
    amount = data.get('amount')
    record_type = data.get('type')
    category = data.get('category')
    record_date = data.get('date')
    note = data.get('note', '')
    
    if not all([amount, record_type, category, record_date]):
        return jsonify({'error': '缺少必要字段'}), 400
    
    if record_type not in ['income', 'expense']:
        return jsonify({'error': '类型必须是 income 或 expense'}), 400
    
    created_at = datetime.now().isoformat()
    
    db = get_db()
    cursor = db.cursor()
    cursor.execute('''
        INSERT INTO records (amount, type, category, date, note, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
    ''', (amount, record_type, category, record_date, note, created_at))
    db.commit()
    
    record_id = cursor.lastrowid
    return jsonify({
        'id': record_id,
        'amount': amount,
        'type': record_type,
        'category': category,
        'date': record_date,
        'note': note
    }), 201

@app.route('/api/records/<int:record_id>', methods=['PUT'])
def update_record(record_id):
    data = request.get_json()
    amount = data.get('amount')
    record_type = data.get('type')
    category = data.get('category')
    record_date = data.get('date')
    note = data.get('note', '')
    
    db = get_db()
    cursor = db.cursor()
    cursor.execute('SELECT * FROM records WHERE id = ?', (record_id,))
    if not cursor.fetchone():
        return jsonify({'error': '记录不存在'}), 404
    
    cursor.execute('''
        UPDATE records 
        SET amount = ?, type = ?, category = ?, date = ?, note = ?
        WHERE id = ?
    ''', (amount, record_type, category, record_date, note, record_id))
    db.commit()
    
    return jsonify({
        'id': record_id,
        'amount': amount,
        'type': record_type,
        'category': category,
        'date': record_date,
        'note': note
    })

@app.route('/api/records/<int:record_id>', methods=['DELETE'])
def delete_record(record_id):
    db = get_db()
    cursor = db.cursor()
    cursor.execute('SELECT * FROM records WHERE id = ?', (record_id,))
    if not cursor.fetchone():
        return jsonify({'error': '记录不存在'}), 404
    
    cursor.execute('DELETE FROM records WHERE id = ?', (record_id,))
    db.commit()
    
    return jsonify({'message': '删除成功'})

@app.route('/api/statistics/monthly', methods=['GET'])
def get_monthly_statistics():
    year = request.args.get('year', type=int, default=datetime.now().year)
    month = request.args.get('month', type=int, default=datetime.now().month)
    
    start_date = f"{year}-{month:02d}-01"
    if month == 12:
        end_date = f"{year + 1}-01-01"
    else:
        end_date = f"{year}-{month + 1:02d}-01"
    
    db = get_db()
    cursor = db.cursor()
    
    cursor.execute('''
        SELECT type, category, SUM(amount) as total
        FROM records
        WHERE date >= ? AND date < ?
        GROUP BY type, category
    ''', (start_date, end_date))
    
    rows = cursor.fetchall()
    
    income_by_category = {}
    expense_by_category = {}
    
    for row in rows:
        record_type = row['type']
        category = row['category']
        total = row['total']
        if record_type == 'income':
            income_by_category[category] = total
        else:
            expense_by_category[category] = total
    
    total_income = sum(income_by_category.values())
    total_expense = sum(expense_by_category.values())
    balance = total_income - total_expense
    
    return jsonify({
        'year': year,
        'month': month,
        'total_income': total_income,
        'total_expense': total_expense,
        'balance': balance,
        'income_by_category': income_by_category,
        'expense_by_category': expense_by_category
    })

@app.route('/api/statistics/today', methods=['GET'])
def get_today_statistics():
    today = date.today().isoformat()
    
    db = get_db()
    cursor = db.cursor()
    
    cursor.execute('''
        SELECT type, SUM(amount) as total
        FROM records
        WHERE date = ?
        GROUP BY type
    ''', (today,))
    
    rows = cursor.fetchall()
    
    today_income = 0
    today_expense = 0
    
    for row in rows:
        total = row['total'] if row['total'] is not None else 0.0
        if row['type'] == 'income':
            today_income = total
        else:
            today_expense = total
    
    return jsonify({
        'date': today,
        'today_income': float(today_income),
        'today_expense': float(today_expense),
        'today_balance': float(today_income - today_expense)
    })

@app.route('/api/categories', methods=['GET'])
def get_categories():
    return jsonify({
        'income': INCOME_CATEGORIES,
        'expense': EXPENSE_CATEGORIES
    })

@app.route('/api/budgets', methods=['GET'])
def get_budgets():
    db = get_db()
    cursor = db.cursor()
    cursor.execute('SELECT * FROM budgets ORDER BY category')
    rows = cursor.fetchall()
    budgets = []
    for row in rows:
        budgets.append({
            'id': row['id'],
            'category': row['category'],
            'amount': row['amount']
        })
    return jsonify(budgets)

@app.route('/api/budgets', methods=['POST'])
def set_budget():
    data = request.get_json()
    category = data.get('category')
    amount = data.get('amount', 0)
    
    if not category:
        return jsonify({'error': '缺少分类参数'}), 400
    
    if category not in EXPENSE_CATEGORIES:
        return jsonify({'error': '只能为支出分类设置预算'}), 400
    
    updated_at = datetime.now().isoformat()
    
    db = get_db()
    cursor = db.cursor()
    
    cursor.execute('''
        INSERT INTO budgets (category, amount, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(category) DO UPDATE SET amount = ?, updated_at = ?
    ''', (category, amount, updated_at, amount, updated_at))
    db.commit()
    
    cursor.execute('SELECT * FROM budgets WHERE category = ?', (category,))
    row = cursor.fetchone()
    
    return jsonify({
        'id': row['id'],
        'category': row['category'],
        'amount': row['amount']
    })

@app.route('/api/budgets/<category>', methods=['DELETE'])
def delete_budget(category):
    db = get_db()
    cursor = db.cursor()
    
    cursor.execute('SELECT * FROM budgets WHERE category = ?', (category,))
    if not cursor.fetchone():
        return jsonify({'error': '预算不存在'}), 404
    
    cursor.execute('DELETE FROM budgets WHERE category = ?', (category,))
    db.commit()
    
    return jsonify({'message': '删除成功'})

@app.route('/api/budgets/status', methods=['GET'])
def get_budget_status():
    year = request.args.get('year', type=int, default=datetime.now().year)
    month = request.args.get('month', type=int, default=datetime.now().month)
    
    start_date = f"{year}-{month:02d}-01"
    if month == 12:
        end_date = f"{year + 1}-01-01"
    else:
        end_date = f"{year}-{month + 1:02d}-01"
    
    db = get_db()
    cursor = db.cursor()
    
    cursor.execute('SELECT * FROM budgets ORDER BY category')
    budget_rows = cursor.fetchall()
    
    cursor.execute('''
        SELECT category, SUM(amount) as total
        FROM records
        WHERE type = 'expense' AND date >= ? AND date < ?
        GROUP BY category
    ''', (start_date, end_date))
    
    expense_rows = cursor.fetchall()
    expense_by_category = {row['category']: row['total'] for row in expense_rows}
    
    result = []
    has_warning = False
    has_overage = False
    
    for row in budget_rows:
        category = row['category']
        budget = row['amount']
        spent = expense_by_category.get(category, 0)
        percentage = (spent / budget * 100) if budget > 0 else 0
        
        status = 'normal'
        if budget > 0:
            if percentage >= 100:
                status = 'overage'
                has_overage = True
            elif percentage >= 80:
                status = 'warning'
                has_warning = True
        
        result.append({
            'category': category,
            'budget': budget,
            'spent': spent,
            'remaining': max(0, budget - spent),
            'percentage': round(percentage, 1),
            'status': status
        })
    
    overall_status = 'normal'
    if has_overage:
        overall_status = 'overage'
    elif has_warning:
        overall_status = 'warning'
    
    return jsonify({
        'year': year,
        'month': month,
        'overall_status': overall_status,
        'budgets': result
    })

if __name__ == '__main__':
    init_db()
    app.run(debug=True, port=5000)
