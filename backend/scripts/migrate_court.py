import sqlite3
import os

def run_migration():
    db_path = os.path.join(os.path.dirname(__file__), '..', '..', 'prisma', 'dev.db')
    db_path = os.path.abspath(db_path)
    print(f"Connecting to database at {db_path}...")
    
    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()

    # 1. Create clm_court_sync_settings table
    cursor.execute('''
    CREATE TABLE IF NOT EXISTS clm_court_sync_settings (
        id TEXT PRIMARY KEY,
        email_trigger_time TEXT NOT NULL DEFAULT '17:00',
        additional_recipients TEXT,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
    ''')
    print("Table clm_court_sync_settings created or verified.")

    # Insert default row if not exists
    cursor.execute('''
    INSERT OR IGNORE INTO clm_court_sync_settings (id, email_trigger_time, additional_recipients)
    VALUES ('default', '17:00', '')
    ''')
    print("Default settings row seeded.")

    # 2. Add associate_id column to clm_firm_advocate_registry
    try:
        cursor.execute('ALTER TABLE clm_firm_advocate_registry ADD COLUMN associate_id TEXT REFERENCES User(id)')
        print("Added associate_id column to clm_firm_advocate_registry.")
    except sqlite3.OperationalError as e:
        if "duplicate column name" in str(e).lower() or "already exists" in str(e).lower():
            print("associate_id column already exists in clm_firm_advocate_registry.")
        else:
            raise e

    conn.commit()
    conn.close()
    print("Database migration completed successfully!")

if __name__ == '__main__':
    run_migration()
