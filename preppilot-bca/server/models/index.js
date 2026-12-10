const sequelize = require('../dbconfig');
const User = require('./User');
const Question = require('./Question');
const Interview = require('./Interview');
const Answer = require('./Answer');

// One-to-Many: one user can give many interviews
User.hasMany(Interview, { foreignKey: 'userId', onDelete: 'CASCADE' });
Interview.belongsTo(User, { foreignKey: 'userId' });

// One-to-Many: one interview has many answers
Interview.hasMany(Answer, { foreignKey: 'interviewId', onDelete: 'CASCADE' });
Answer.belongsTo(Interview, { foreignKey: 'interviewId' });

// every answer belongs to a question
Question.hasMany(Answer, { foreignKey: 'questionId', onDelete: 'CASCADE' });
Answer.belongsTo(Question, { foreignKey: 'questionId' });

module.exports = { sequelize, User, Question, Interview, Answer };
