const { DataTypes } = require('sequelize');
const sequelize = require('../dbconfig');
// one interview question for a job role
const Question = sequelize.define('Question', {
    role: {
        type: DataTypes.STRING,
        allowNull: false,
    },
    question: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    // important words a good answer should have (comma separated)
    keywords: {
        type: DataTypes.STRING,
        allowNull: false,
    },
});
module.exports = Question;
