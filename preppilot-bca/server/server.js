const express = require('express');
const cors = require('cors');
const { sequelize } = require('./models');
const { addDefaultQuestions } = require('./queries/questionQueries');
const userRoutes = require('./routes/userRoutes');
const questionRoutes = require('./routes/questionRoutes');
const interviewRoutes = require('./routes/interviewRoutes');

const app = express();
app.use(cors()); // allow React app (port 5173) to call this server
app.use(express.json());

app.get('/', (req, res) => {
    res.send('PrepPilot server is running successfully!');
});

app.use('/api', userRoutes);
app.use('/api', questionRoutes);
app.use('/api', interviewRoutes);

// create tables (if not created) and then start the server
sequelize.sync().then(async () => {
    console.log('Connected to MySQL. Tables ready');
    await addDefaultQuestions();
    app.listen(3000, () => console.log('Server running on http://localhost:3000'));
}).catch((err) => {
    console.log('Database connection failed:', err.message);
});
