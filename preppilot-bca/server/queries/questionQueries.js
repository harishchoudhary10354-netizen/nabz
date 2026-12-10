const { Question } = require('../models');
const defaultQuestions = require('../questions');

// 1. Get all questions (or only of one role)
const getQuestions = async (role) => {
    if (role) {
        return await Question.findAll({ where: { role } });
    }
    return await Question.findAll({ order: [['role', 'ASC']] });
};

// 2. Get list of roles (Web Developer, Java Developer ...)
const getRoles = async () => {
    const rows = await Question.findAll({ attributes: ['role'], group: ['role'] });
    return rows.map((row) => row.role);
};

// 3. Add a question
const addQuestion = async (data) => {
    return await Question.create(data);
};

// 4. Update a question
const updateQuestion = async (id, data) => {
    const [updated] = await Question.update(data, { where: { id } });
    return updated;
};

// 5. Delete a question
const deleteQuestion = async (id) => {
    return await Question.destroy({ where: { id } });
};

// 6. Add default questions if table is empty
const addDefaultQuestions = async () => {
    const count = await Question.count();
    if (count === 0) {
        await Question.bulkCreate(defaultQuestions);
        console.log('Default questions added');
    }
};

module.exports = {
    getQuestions,
    getRoles,
    addQuestion,
    updateQuestion,
    deleteQuestion,
    addDefaultQuestions,
};
