const { DataTypes } = require('sequelize');
const sequelize = require('../dbconfig');
// answer of one question inside an interview
const Answer = sequelize.define('Answer', {
    answer: {
        type: DataTypes.TEXT,
    },
    score: {
        type: DataTypes.INTEGER, // out of 10
        defaultValue: 0,
    },
    feedback: {
        type: DataTypes.TEXT,
    },
});
module.exports = Answer;
