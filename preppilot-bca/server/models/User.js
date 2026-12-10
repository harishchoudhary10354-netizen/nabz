const { DataTypes } = require('sequelize');
const sequelize = require('../dbconfig');
// model = the shape of the "users" table
const User = sequelize.define('User', {
    name: {
        type: DataTypes.STRING,
        allowNull: false,
    },
    email: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
        validate: { isEmail: { msg: 'Please enter a valid email' } },
    },
    password: {
        type: DataTypes.STRING,
        allowNull: false,
    },
});
module.exports = User;
