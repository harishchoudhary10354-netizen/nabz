const { sequelize, Interview, Question, Answer, CameraReport } = require('../models');
const checkAnswer = require('../checkAnswer');
const checkConfidence = require('../checkConfidence');

// 1. Start interview: pick 5 random questions of the selected role
const startInterview = async (userId, role) => {
    const questions = await Question.findAll({
        where: { role },
        attributes: ['id', 'question'], // do not send keywords to frontend
        order: sequelize.random(),
        limit: 5,
    });
    if (questions.length === 0) {
        throw new Error('No questions found for this role');
    }
    const interview = await Interview.create({ userId, role });
    return { interview, questions };
};

// 2. Submit answers: check every answer and save the score
//    camera = numbers counted by the camera in the browser
const submitAnswers = async (interviewId, answers, camera) => {
    const interview = await Interview.findByPk(interviewId);
    if (!interview) {
        throw new Error('Interview not found');
    }
    if (interview.status === 'completed') {
        throw new Error('This interview is already submitted');
    }
    let total = 0;
    for (const item of answers) {
        const question = await Question.findByPk(item.questionId);
        if (!question) continue;
        const result = checkAnswer(item.answer, question.keywords);
        await Answer.create({
            interviewId,
            questionId: question.id,
            answer: item.answer,
            score: result.score,
            feedback: result.feedback,
        });
        total += result.score;
    }
    // convert total marks into percentage
    interview.score = Math.round((total / (answers.length * 10)) * 100);
    interview.status = 'completed';
    await interview.save();

    // save camera report (if camera was used)
    const report = checkConfidence(camera);
    if (report) {
        await CameraReport.create({ ...report, interviewId: interview.id });
    }
    return interview;
};

// 3. Get one interview with all answers and questions (for result page)
const getInterviewResult = async (id) => {
    return await Interview.findByPk(id, {
        include: [
            { model: Answer, include: [{ model: Question, attributes: ['question'] }] },
            { model: CameraReport },
        ],
        order: [[Answer, 'id', 'ASC']],
    });
};

// 4. Delete interview
const deleteInterview = async (id) => {
    return await Interview.destroy({ where: { id } });
};

module.exports = { startInterview, submitAnswers, getInterviewResult, deleteInterview };
