const express = require('express');
const router = express.Router();
const q = require('../queries/userQueries');

// 1. Register
router.post('/register', async (req, res) => {
    try {
        res.status(201).json(await q.registerUser(req.body));
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// 2. Login
router.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        res.json(await q.loginUser(email, password));
    } catch (err) {
        res.status(401).json({ error: err.message });
    }
});

// 3. Interview history of a user
router.get('/users/:id/interviews', async (req, res) => {
    const interviews = await q.getUserInterviews(req.params.id);
    res.json(interviews);
});

module.exports = router;
