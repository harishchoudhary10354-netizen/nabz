const { Sequelize } = require('sequelize');
// connect to MySQL: (database, username, password, options)
const sequelize = new Sequelize('preppilot_db', 'root', '', { // no password (XAMPP)
    host: 'localhost',
    dialect: 'mysql',
    port: 3306,
    logging: false,
});
module.exports = sequelize;
