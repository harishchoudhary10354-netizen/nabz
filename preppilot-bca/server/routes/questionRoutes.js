const express = require('express');
const router = express.Router();
const q = require('../queries/questionQueries');

// 1. Get all questions  (example: /api/questions?role=HR Round)
router.get('/questions', async (req, res) => {
    res.json(await q.getQuestions(req.query.role));
});

// 2. Get all roles
router.get('/roles', async (req, res) => {
    res.json(await q.getRoles());
});

// 3. Add question
router.post('/questions', async (req, res) => {
    try {
        res.status(201).json(await q.addQuestion(req.body));
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// 4. Update question
router.put('/questions/:id', async (req, res) => {
    const updated = await q.updateQuestion(req.params.id, req.body);
    updated ? res.json({ message: 'Question updated successfully' }) : res.status(404).json({ error: 'Question not found' });
});

// 5. Delete question
router.delete('/questions/:id', async (req, res) => {
    const deleted = await q.deleteQuestion(req.params.id);
    deleted ? res.json({ message: 'Question deleted successfully' }) : res.status(404).json({ error: 'Question not found' });
});

module.exports = router;
