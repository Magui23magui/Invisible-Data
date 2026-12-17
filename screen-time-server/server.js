
const express = require("express");
const db = require("./database");

// Apagar dados anteriores sempre que o servidor inicia
db.prepare("DELETE FROM applications").run();
db.prepare("DELETE FROM participants").run();

console.log("Base de dados limpa. Pronta para nova sessão!");

const app = express();
const PORT = 3000;

app.use(express.json());

// Rota inicial
app.get("/", (req, res) => {
    res.send("Screen Time Server está ativo!");
});

// Receber dados de um participante
app.post("/api/participants", (req, res) => {
    const data = req.body;

    if (!data || !Array.isArray(data.applications)) {
        return res.status(400).json({
            error: "Formato de dados inválido."
        });
    }

    if (!data.date || !data.capturedAt) {
        return res.status(400).json({
            error: "Faltam campos obrigatórios."
        });
    }

    const insertParticipant = db.prepare(`
        INSERT INTO participants (
            participant_id,
            date,
            captured_at,
            timezone,
            period
        )
        VALUES (?, ?, ?, ?, ?)
    `);

    const insertApplication = db.prepare(`
        INSERT INTO applications (
            participant_record_id,
            name,
            package_name,
            usage_seconds
        )
        VALUES (?, ?, ?, ?)
    `);

    const saveParticipant = db.transaction(() => {
        const result = insertParticipant.run(
            data.participantId || null,
            data.date,
            data.capturedAt,
            data.timezone || null,
            data.period || null
        );

        const participantRecordId = result.lastInsertRowid;

        for (const appData of data.applications) {
            insertApplication.run(
                participantRecordId,
                appData.name,
                appData.packageName,
                appData.usageSeconds
            );
        }

        return participantRecordId;
    });

    try {
        const id = saveParticipant();

        console.log(`Participante guardado com ID ${id}`);

        res.status(201).json({
            message: "Dados guardados na base de dados!",
            participantRecordId: id
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            error: "Não foi possível guardar os dados."
        });
    }
});

// Consultar participantes e respetivas aplicações
app.get("/api/participants", (req, res) => {
    const participants = db.prepare(`
        SELECT * FROM participants
        ORDER BY id DESC
    `).all();

    const applications = db.prepare(`
        SELECT * FROM applications
    `).all();

    const result = participants.map(participant => ({
        ...participant,
        applications: applications.filter(
            app => app.participant_record_id === participant.id
        )
    }));

    res.json(result);
});

// Iniciar servidor
app.listen(PORT, "0.0.0.0", () => {
    console.log(`Servidor ativo na porta ${PORT}`);
});
