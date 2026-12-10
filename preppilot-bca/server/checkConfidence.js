// Confidence checker (camera analysis).
// The browser watches the face during the interview and counts frames:
//   totalFrames      - all frames checked
//   faceFrames       - frames where a face was found
//   eyeFrames        - frames where eyes were open (used for eye contact)
//   eyeContactFrames - frames where user was looking at the camera/screen
//   movingFrames     - frames where the head moved a lot
//   smileFrames      - frames where user was smiling
//   otherFaceFrames  - frames where more than one face was seen
//   blinks           - number of blinks
//   seconds          - how long the camera was on
// From these numbers we calculate scores and write honest feedback.

const percent = (part, total) => (total > 0 ? Math.round((part / total) * 100) : 0);

const checkConfidence = (data) => {
    // less than 10 seconds of video is not enough to judge
    if (!data || data.seconds < 10 || data.totalFrames < 30) {
        return null;
    }

    const faceVisible = percent(data.faceFrames, data.totalFrames);
    const eyeContact = percent(data.eyeContactFrames, data.eyeFrames);
    const steadiness = 100 - percent(data.movingFrames, data.faceFrames);
    const smile = percent(data.smileFrames, data.faceFrames);

    // blinks per minute (only the time when face was visible)
    const faceMinutes = (data.seconds * faceVisible) / 100 / 60;
    const blinkRate = faceMinutes > 0 ? Math.round(data.blinks / faceMinutes) : 0;

    // normal blink rate is about 15-20 per minute. Very fast blinking can be a sign of nervousness
    let calmness = 100;
    if (blinkRate > 30) {
        calmness = Math.max(0, 100 - (blinkRate - 30) * 3);
    }

    // final confidence score (weights: eye contact 40%, face visible 20%, steadiness 20%, calmness 20%)
    let confidence = Math.round(eyeContact * 0.4 + faceVisible * 0.2 + steadiness * 0.2 + calmness * 0.2);
    if (faceVisible < 30) {
        confidence = Math.min(confidence, 30); // we could not see the user properly
    }

    // honest feedback
    const feedback = [];

    if (faceVisible < 70) {
        feedback.push('Your face was out of the camera ' + (100 - faceVisible) + '% of the time. Sit in front of the camera with your full face visible, like in a real video interview.');
    }

    if (eyeContact >= 75) {
        feedback.push('Very good eye contact (' + eyeContact + '%). You looked at the interviewer most of the time.');
    } else if (eyeContact >= 50) {
        feedback.push('Average eye contact (' + eyeContact + '%). You looked away quite often. Try to look at the camera while you speak.');
    } else {
        feedback.push('Poor eye contact (' + eyeContact + '%). You were looking away most of the time. Interviewers may take this as nervousness or reading from notes.');
    }

    if (steadiness >= 80) {
        feedback.push('Your head and body were steady. This shows you were calm.');
    } else if (steadiness >= 60) {
        feedback.push('You moved your head a little too much (steadiness ' + steadiness + '%). Try to sit straight and relaxed.');
    } else {
        feedback.push('You were moving a lot (steadiness ' + steadiness + '%). This looks restless. Sit straight and keep your head still.');
    }

    if (blinkRate > 30) {
        feedback.push('You blinked ' + blinkRate + ' times per minute (normal is 15-20). Fast blinking is often a sign of nervousness. Take a deep breath before answering.');
    }

    if (smile < 5) {
        feedback.push('You did not smile at all. A small smile at the start and end of answers makes you look more confident and friendly.');
    } else if (smile > 60) {
        feedback.push('You were smiling almost all the time. Smiling is good, but keep a serious face while explaining technical answers.');
    } else {
        feedback.push('Good facial expression. You smiled naturally.');
    }

    if (percent(data.otherFaceFrames, data.totalFrames) > 10) {
        feedback.push('Another person was seen in the camera. In a real interview you must be alone in the room.');
    }

    if (confidence >= 75) {
        feedback.push('Overall you looked confident. Keep it up!');
    } else if (confidence >= 50) {
        feedback.push('Overall you looked a little nervous. Practice more mock interviews in front of the camera.');
    } else {
        feedback.push('Overall you did not look confident. Practice answering while looking at the camera and sitting still.');
    }

    return { faceVisible, eyeContact, steadiness, smile, blinkRate, confidence, feedback: feedback.join('\n') };
};

module.exports = checkConfidence;
