
const express = require("express");
const crypto = require("crypto");
const { pool, initDb } = require("./database");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// Sessão atualmente ativa
let activeSessionId = null;


// =====================================
// ROTA INICIAL
// =====================================

app.get("/", (req, res) => {
    res.send("Screen Time Server está ativo!");
});


// =====================================
// CRIAR NOVA SESSÃO
// =====================================

app.post("/api/sessions", async (req, res) => {

    try {

        // Terminar sessões anteriores que ainda estejam abertas
        await pool.query(`
            UPDATE installation_sessions
            SET ended_at = NOW()
            WHERE ended_at IS NULL
        `);

        // Gerar novo identificador
        const sessionId = crypto.randomUUID();

        await pool.query(
            `INSERT INTO installation_sessions (id)
             VALUES ($1)`,
            [sessionId]
        );

        activeSessionId = sessionId;

        console.log("Nova sessão iniciada:", sessionId);

        res.status(201).json({
            message: "Nova sessão iniciada.",
            sessionId: sessionId
        });

    } catch (error) {

        console.error("Erro ao criar sessão:", error);

        res.status(500).json({
            error: "Não foi possível iniciar a sessão."
        });
    }
});


// =====================================
// RECEBER DADOS DE UM PARTICIPANTE
// =====================================

app.post("/api/participants", async (req, res) => {

    const data = req.body;

    if (!activeSessionId) {
        return res.status(503).json({
            error: "Não existe uma sessão ativa."
        });
    }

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

    let client;

    try {

        client = await pool.connect();

        await client.query("BEGIN");

        const participantResult = await client.query(
            `INSERT INTO participants (
                participant_id,
                date,
                captured_at,
                timezone,
                period,
                session_id
            )
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING id`,
            [
                data.participantId || null,
                data.date,
                data.capturedAt,
                data.timezone || null,
                data.period || null,
                activeSessionId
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

        console.log(
            `Participante guardado: ${participantRecordId}`
        );

        res.status(201).json({
            message: "Dados guardados na base de dados!",
            participantRecordId
        });

    } catch (error) {

        if (client) {
            await client.query("ROLLBACK");
        }

        console.error("Erro ao guardar dados:", error);

        res.status(500).json({
            error: "Não foi possível guardar os dados."
        });

    } finally {

        if (client) {
            client.release();
        }
    }
});


// =====================================
// CONSULTAR DADOS DA SESSÃO ATUAL
// =====================================

app.get("/api/participants", async (req, res) => {

    const sessionId = req.query.sessionId;

    if (!sessionId) {
        return res.status(400).json({
            error: "É necessário indicar o identificador da sessão."
        });
    }

    try {

        const participantsResult = await pool.query(
            `SELECT *
             FROM participants
             WHERE session_id = $1
             ORDER BY id DESC`,
            [sessionId]
        );

        const participantIds = participantsResult.rows.map(
            participant => participant.id
        );

        if (participantIds.length === 0) {
            return res.json([]);
        }

        const applicationsResult = await pool.query(
            `SELECT *
             FROM applications
             WHERE participant_record_id = ANY($1::bigint[])`,
            [participantIds]
        );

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


// =====================================
// INICIAR SERVIDOR
// =====================================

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
