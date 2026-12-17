
const express = require("express");
const { pool, initDb } = require("./database");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// Rota inicial
app.get("/", (req, res) => {
    res.send("Screen Time Server está ativo!");
});

// Receber dados de um participante
app.post("/api/participants", async (req, res) => {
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

    for (const appData of data.applications) {
        if (
            !appData.name ||
            !appData.packageName ||
            !Number.isInteger(appData.usageSeconds) ||
            appData.usageSeconds < 0
        ) {
            return res.status(400).json({
                error: "Dados de aplicação inválidos."
            });
        }
    }

    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        const participantResult = await client.query(
            `INSERT INTO participants (
                participant_id,
                date,
                captured_at,
                timezone,
                period
            )
            VALUES ($1, $2, $3, $4, $5)
            RETURNING id`,
            [
                data.participantId || null,
                data.date,
                data.capturedAt,
                data.timezone || null,
                data.period || null
            ]
        );

        const participantRecordId = participantResult.rows[0].id;

        for (const appData of data.applications) {
            await client.query(
                `INSERT INTO applications (
                    participant_record_id,
                    name,
                    package_name,
                    usage_seconds
                )
                VALUES ($1, $2, $3, $4)`,
                [
                    participantRecordId,
                    appData.name,
                    appData.packageName,
                    appData.usageSeconds
                ]
            );
        }

        await client.query("COMMIT");

        console.log(`Participante guardado com ID ${participantRecordId}`);

        res.status(201).json({
            message: "Dados guardados na base de dados!",
            participantRecordId
        });

    } catch (error) {
        await client.query("ROLLBACK");

        console.error("Erro ao guardar dados:", error);

        res.status(500).json({
            error: "Não foi possível guardar os dados."
        });

    } finally {
        client.release();
    }
});

// Consultar participantes e respetivas aplicações
app.get("/api/participants", async (req, res) => {
    try {
        const participantsResult = await pool.query(`
            SELECT * FROM participants
            ORDER BY id DESC
        `);

        const applicationsResult = await pool.query(`
            SELECT * FROM applications
        `);

        const applicationsByParticipant = new Map();

        for (const appData of applicationsResult.rows) {
            const key = String(appData.participant_record_id);

            if (!applicationsByParticipant.has(key)) {
                applicationsByParticipant.set(key, []);
            }

            applicationsByParticipant.get(key).push(appData);
        }

        const result = participantsResult.rows.map(participant => ({
            ...participant,
            applications:
                applicationsByParticipant.get(String(participant.id)) || []
        }));

        res.json(result);

    } catch (error) {
        console.error("Erro ao consultar dados:", error);

        res.status(500).json({
            error: "Não foi possível consultar os dados."
        });
    }
});

// Iniciar servidor depois de preparar a base de dados
async function startServer() {
    try {
        await initDb();

        app.listen(PORT, "0.0.0.0", () => {
            console.log(`Servidor ativo na porta ${PORT}`);
        });

    } catch (error) {
        console.error("Erro ao iniciar o servidor:", error);
        process.exit(1);
    }
}

startServer();
