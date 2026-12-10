// Default questions. These are added to the database
// automatically when the questions table is empty.
const questions = [
    // Web Developer
    { role: 'Web Developer', question: 'What is the difference between HTML, CSS and JavaScript?', keywords: 'structure, style, design, behaviour, interactive, browser' },
    { role: 'Web Developer', question: 'What is React and why do we use it?', keywords: 'library, component, virtual dom, state, props, reusable' },
    { role: 'Web Developer', question: 'Explain the difference between GET and POST methods.', keywords: 'url, body, data, server, secure, request' },
    { role: 'Web Developer', question: 'What is a REST API?', keywords: 'http, client, server, json, get, post, put, delete' },
    { role: 'Web Developer', question: 'What is Node.js and where is it used?', keywords: 'javascript, runtime, server, npm, express, backend' },
    { role: 'Web Developer', question: 'What is responsive web design?', keywords: 'mobile, screen, media query, flexbox, layout, device' },

    // Java Developer
    { role: 'Java Developer', question: 'What are the four pillars of OOP?', keywords: 'encapsulation, inheritance, polymorphism, abstraction, class, object' },
    { role: 'Java Developer', question: 'What is the difference between JDK, JRE and JVM?', keywords: 'compile, run, bytecode, library, platform, development' },
    { role: 'Java Developer', question: 'What is the difference between an abstract class and an interface?', keywords: 'abstract, method, implement, extend, multiple, constructor' },
    { role: 'Java Developer', question: 'What is exception handling in Java?', keywords: 'try, catch, finally, throw, error, runtime' },
    { role: 'Java Developer', question: 'What is the difference between ArrayList and LinkedList?', keywords: 'array, node, index, insert, delete, fast' },
    { role: 'Java Developer', question: 'Explain method overloading and method overriding.', keywords: 'same name, parameter, compile, runtime, parent, child' },

    // Data Analyst
    { role: 'Data Analyst', question: 'What does a data analyst do?', keywords: 'collect, clean, analyse, data, report, decision' },
    { role: 'Data Analyst', question: 'What is the difference between WHERE and HAVING in SQL?', keywords: 'filter, row, group by, aggregate, before, after' },
    { role: 'Data Analyst', question: 'How do you handle missing values in a dataset?', keywords: 'remove, mean, median, fill, null, impute' },
    { role: 'Data Analyst', question: 'What are the different types of joins in SQL?', keywords: 'inner, left, right, full, table, matching' },
    { role: 'Data Analyst', question: 'Which tools have you used for data analysis?', keywords: 'excel, sql, python, power bi, pandas, chart' },
    { role: 'Data Analyst', question: 'What is the difference between mean, median and mode?', keywords: 'average, middle, frequent, outlier, value' },

    // HR Round
    { role: 'HR Round', question: 'Tell me about yourself.', keywords: 'name, education, bca, skills, project, goal' },
    { role: 'HR Round', question: 'What are your strengths and weaknesses?', keywords: 'strength, weakness, improve, team, learn, example' },
    { role: 'HR Round', question: 'Why should we hire you?', keywords: 'skills, learn, company, team, hard work, contribute' },
    { role: 'HR Round', question: 'Where do you see yourself in five years?', keywords: 'grow, learn, responsibility, skills, company, goal' },
    { role: 'HR Round', question: 'Tell me about your final year project.', keywords: 'project, problem, technology, team, role, result' },
    { role: 'HR Round', question: 'How do you handle pressure or tight deadlines?', keywords: 'plan, priority, time, calm, team, example' },
];

module.exports = questions;
