
const Database = require("better-sqlite3");
const path = require("path");

// Criar ou abrir a base de dados
const db = new Database(
    path.join(__dirname, "screen-time.db")
);

// Criar tabela de participantes
db.exec(`
    CREATE TABLE IF NOT EXISTS participants (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        participant_id TEXT,
        date TEXT NOT NULL,
        captured_at TEXT NOT NULL,
        timezone TEXT,
        period TEXT
    );
`);

// Criar tabela de aplicações
db.exec(`
    CREATE TABLE IF NOT EXISTS applications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        participant_record_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        package_name TEXT NOT NULL,
        usage_seconds INTEGER NOT NULL,
        FOREIGN KEY (participant_record_id)
            REFERENCES participants(id)
    );
`);

// Ativar as chaves estrangeiras
db.pragma("foreign_keys = ON");

module.exports = db;
