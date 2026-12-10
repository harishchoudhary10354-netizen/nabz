const { DataTypes } = require('sequelize');
const sequelize = require('../dbconfig');
// result of camera analysis of one interview (all values in %, except blinkRate)
const CameraReport = sequelize.define('CameraReport', {
    faceVisible: DataTypes.INTEGER, // face was inside camera
    eyeContact: DataTypes.INTEGER, // looking at camera / screen
    steadiness: DataTypes.INTEGER, // head was not moving too much
    smile: DataTypes.INTEGER, // smiling time
    blinkRate: DataTypes.INTEGER, // blinks per minute
    confidence: DataTypes.INTEGER, // final confidence score
    feedback: DataTypes.TEXT, // feedback lines separated by new line
});
module.exports = CameraReport;
