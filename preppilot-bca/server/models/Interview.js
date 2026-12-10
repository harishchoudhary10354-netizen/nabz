const { DataTypes } = require('sequelize');
const sequelize = require('../dbconfig');
// one mock interview given by a user
const Interview = sequelize.define('Interview', {
    role: {
        type: DataTypes.STRING,
        allowNull: false,
    },
    score: {
        type: DataTypes.INTEGER, // out of 100
        defaultValue: 0,
    },
    status: {
        type: DataTypes.STRING, // "started" or "completed"
        defaultValue: 'started',
    },
});
module.exports = Interview;
