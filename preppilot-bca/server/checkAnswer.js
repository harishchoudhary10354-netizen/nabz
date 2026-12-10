// Simple answer checker (keyword matching).
// Every question has some important keywords. We count how many
// keywords the user used in the answer and give marks out of 10.

const checkAnswer = (answer, keywords) => {
    const text = (answer || '').toLowerCase();
    const list = keywords.split(',').map((k) => k.trim().toLowerCase());

    const found = list.filter((word) => text.includes(word));
    const missing = list.filter((word) => !text.includes(word));

    let score = Math.round((found.length / list.length) * 10);

    // very short answers cannot get full marks
    const wordCount = text.split(' ').filter((w) => w !== '').length;
    if (wordCount < 15 && score > 5) {
        score = 5;
    }

    let feedback = '';
    if (wordCount === 0) {
        feedback = 'You did not answer this question.';
    } else if (score >= 8) {
        feedback = 'Excellent answer! ';
    } else if (score >= 5) {
        feedback = 'Good answer, but it can be better. ';
    } else {
        feedback = 'Weak answer. Try to explain in more detail. ';
    }
    if (wordCount > 0 && wordCount < 15) {
        feedback += 'Your answer is too short. ';
    }
    if (found.length > 0) {
        feedback += 'Good points: ' + found.join(', ') + '. ';
    }
    if (missing.length > 0 && wordCount > 0) {
        feedback += 'You can also talk about: ' + missing.join(', ') + '.';
    }

    return { score, feedback };
};

module.exports = checkAnswer;
