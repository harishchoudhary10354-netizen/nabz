const express = require('express');
const router = express.Router();
const q = require('../queries/interviewQueries');

// 1. Start new interview
router.post('/interviews', async (req, res) => {
    try {
        const { userId, role } = req.body;
        res.status(201).json(await q.startInterview(userId, role));
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// 2. Submit answers of an interview
router.post('/interviews/:id/submit', async (req, res) => {
    try {
        res.json(await q.submitAnswers(req.params.id, req.body.answers, req.body.camera));
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// 3. Get result of an interview
router.get('/interviews/:id', async (req, res) => {
    const interview = await q.getInterviewResult(req.params.id);
    interview ? res.json(interview) : res.status(404).json({ error: 'Interview not found' });
});

// 4. Delete interview
router.delete('/interviews/:id', async (req, res) => {
    const deleted = await q.deleteInterview(req.params.id);
    deleted ? res.json({ message: 'Interview deleted successfully' }) : res.status(404).json({ error: 'Interview not found' });
});

module.exports = router;
