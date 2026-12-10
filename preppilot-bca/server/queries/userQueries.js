const bcrypt = require('bcryptjs');
const { User, Interview, CameraReport } = require('../models');

// 1. Register new user (password is saved in hashed form)
const registerUser = async (data) => {
    if (!data.password || data.password.length < 6) {
        throw new Error('Password must be at least 6 characters');
    }
    const oldUser = await User.findOne({ where: { email: data.email } });
    if (oldUser) {
        throw new Error('Email is already registered');
    }
    const hashedPassword = await bcrypt.hash(data.password, 10);
    const user = await User.create({
        name: data.name,
        email: data.email,
        password: hashedPassword,
    });
    return { id: user.id, name: user.name, email: user.email };
};

// 2. Login user
const loginUser = async (email, password) => {
    const user = await User.findOne({ where: { email } });
    if (!user) {
        throw new Error('Invalid email or password');
    }
    const match = await bcrypt.compare(password || '', user.password);
    if (!match) {
        throw new Error('Invalid email or password');
    }
    return { id: user.id, name: user.name, email: user.email };
};

// 3. Get all interviews of one user (newest first)
const getUserInterviews = async (userId) => {
    return await Interview.findAll({
        where: { userId },
        include: [{ model: CameraReport, attributes: ['confidence'] }],
        order: [['createdAt', 'DESC']],
    });
};

module.exports = { registerUser, loginUser, getUserInterviews };
