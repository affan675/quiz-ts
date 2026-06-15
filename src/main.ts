// src/main.ts – full TypeScript quiz with discriminated unions, timer, review & score

// ---------- 1. Type definitions (discriminated union) ----------
type BaseQuestion = {
  id: number;
  text: string;
  explanation: string;
  points: number;
};

type MCQ = BaseQuestion & {
  type: 'mcq';
  options: string[];
  correctAnswer: string;
};

type TrueFalse = BaseQuestion & {
  type: 'truefalse';
  correctAnswer: boolean;
};

type FillBlank = BaseQuestion & {
  type: 'fillblank';
  correctAnswer: string;   // stored lowercase normalized
};

type Question = MCQ | TrueFalse | FillBlank;

// ---------- 2. Sample quiz data (rich questions) ----------
const questions: Question[] = [
  {
    id: 1,
    type: 'mcq',
    text: 'What is the capital city of Japan?',
    options: ['Seoul', 'Beijing', 'Tokyo', 'Bangkok'],
    correctAnswer: 'Tokyo',
    explanation: 'Tokyo has been the capital of Japan since 1868.',
    points: 1,
  },
  {
    id: 2,
    type: 'truefalse',
    text: 'TypeScript is a strictly typed superset of JavaScript.',
    correctAnswer: true,
    explanation: 'TypeScript adds optional static types and compiles to plain JavaScript.',
    points: 1,
  },
  {
    id: 3,
    type: 'fillblank',
    text: 'The main chemical element for diamond is ______.',
    correctAnswer: 'carbon',
    explanation: 'Diamond is an allotrope of carbon, arranged in a crystal lattice.',
    points: 1,
  },
  {
    id: 4,
    type: 'mcq',
    text: 'Which HTML tag is used to link an external CSS file?',
    options: ['<style>', '<link>', '<css>', '<script>'],
    correctAnswer: '<link>',
    explanation: 'The <link> tag with rel="stylesheet" is used to link external CSS.',
    points: 1,
  },
  {
    id: 5,
    type: 'truefalse',
    text: 'The Pacific Ocean is the largest ocean on Earth.',
    correctAnswer: true,
    explanation: 'The Pacific Ocean covers about 63.8 million square miles.',
    points: 1,
  },
  {
    id: 6,
    type: 'fillblank',
    text: 'The JavaScript framework developed by Google is ______.',
    correctAnswer: 'angular',
    explanation: 'Angular (developed by Google) is a TypeScript-based framework.',
    points: 1,
  },
];

// ---------- 3. App state ----------
let currentIndex = 0;
let userAnswers: (string | boolean | null)[] = new Array(questions.length).fill(null);
let quizFinished = false;
let timerInterval: number | null = null;
let timeLeft = 18;          // seconds per question
let answerLock = false;     // prevent multiple answers
let nextBtnEnabled = false;

// DOM elements (dynamically referenced)
let appContainer: HTMLElement;

// Helper: total possible score
const totalPoints = questions.reduce((sum, q) => sum + q.points, 0);

// ---------- 4. Core render & UI logic ----------
function renderApp(): void {
  if (quizFinished) return;
  const q = questions[currentIndex];
  const progressPercent = ((currentIndex) / questions.length) * 100;
  
  const html = `
    <div class="quiz-header">
      <span class="progress-text">Question ${currentIndex+1} / ${questions.length}</span>
      <span class="timer" id="timerDisplay">⏱️ ${timeLeft}s</span>
    </div>
    <div class="progress-bar-container">
      <div class="progress-fill" style="width: ${progressPercent}%;"></div>
    </div>
    <div class="question-text" id="questionText">${escapeHtml(q.text)}</div>
    <div class="answer-area" id="answerArea"></div>
    <div class="feedback" id="feedbackArea"></div>
    <button class="next-btn" id="nextButton" disabled>${currentIndex + 1 === questions.length ? 'Finish ✨' : 'Next →'}</button>
  `;
  
  appContainer.innerHTML = html;
  
  // render dynamic answer controls based on question type
  const answerArea = document.getElementById('answerArea') as HTMLDivElement;
  renderAnswerInputs(q, answerArea);
  
  // attach next button listener after injection
  const nextBtn = document.getElementById('nextButton') as HTMLButtonElement;
  nextBtn.addEventListener('click', handleNext);
  
  // reset timer + lock state for new question
  resetAndStartTimer();
  answerLock = false;
  updateNextButtonState(false);
  
  // if previously answered this question (e.g., after restart or navigation edge) restore?
  const existingAnswer = userAnswers[currentIndex];
  if (existingAnswer !== null) {
    // disable interactions and show feedback again?
    // but we re-render from fresh; simpler: prevent answer lock scenario.
    // However better to disable if answer already exists (review mode)
    if (existingAnswer !== null) {
      lockQuestionAfterAnswer();
      showPersistedFeedback(q, existingAnswer);
    }
  }
}

// renders specific answer components (type-safe)
function renderAnswerInputs(q: Question, container: HTMLDivElement): void {
  container.innerHTML = '';
  
  switch (q.type) {
    case 'mcq':
      renderMCQControls(q, container);
      break;
    case 'truefalse':
      renderTrueFalseControls(q, container);
      break;
    case 'fillblank':
      renderFillBlankControls(q, container);
      break;
    default:
      const exhaustiveCheck: never = q;
  }
}

function renderMCQControls(q: MCQ, container: HTMLDivElement): void {
  q.options.forEach(opt => {
    const btn = document.createElement('button');
    btn.textContent = opt;
    btn.className = 'answer-btn';
    btn.addEventListener('click', () => {
      if (answerLock) return;
      handleAnswer(opt, q);
      // visual marking: after answer, disable all MCQ buttons
      disableAllAnswerBtns(container);
    });
    container.appendChild(btn);
  });
}

function renderTrueFalseControls(q: TrueFalse, container: HTMLDivElement): void {
  ['True', 'False'].forEach(val => {
    const btn = document.createElement('button');
    btn.textContent = val;
    btn.className = 'answer-btn';
    btn.addEventListener('click', () => {
      if (answerLock) return;
      const boolAnswer = val === 'True';
      handleAnswer(boolAnswer, q);
      disableAllAnswerBtns(container);
    });
    container.appendChild(btn);
  });
}

function renderFillBlankControls(q: FillBlank, container: HTMLDivElement): void {
  const inputGroup = document.createElement('div');
  inputGroup.style.display = 'flex';
  inputGroup.style.gap = '0.75rem';
  inputGroup.style.width = '100%';
  inputGroup.style.flexWrap = 'wrap';
  
  const input = document.createElement('input');
  input.type = 'text';
  input.placeholder = 'Type your answer...';
  input.className = 'fill-input';
  const submitBtn = document.createElement('button');
  submitBtn.textContent = 'Submit';
  submitBtn.className = 'fill-submit';
  
  const handleSubmit = () => {
    if (answerLock) return;
    const rawAnswer = input.value.trim();
    if (rawAnswer === '') {
      showFeedbackMessage('⚠️ Please enter an answer before submitting.', false, null);
      return;
    }
    const normalized = rawAnswer.toLowerCase();
    handleAnswer(normalized, q);
    answerLock = true;
    input.disabled = true;
    submitBtn.disabled = true;
    disableAllAnswerBtns(container);
  };
  
  submitBtn.addEventListener('click', handleSubmit);
  input.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') handleSubmit();
  });
  
  inputGroup.appendChild(input);
  inputGroup.appendChild(submitBtn);
  container.appendChild(inputGroup);
}

// universal answer handler (saves, shows feedback, disables timer, enables next)
function handleAnswer(answer: string | boolean, question: Question): void {
  if (answerLock) return;
  answerLock = true;
  
  // save answer
  userAnswers[currentIndex] = answer;
  
  // determine correctness
  let isCorrect = false;
  let correctDisplay: string | boolean = '';
  
  if (question.type === 'mcq') {
    isCorrect = (answer as string) === question.correctAnswer;
    correctDisplay = question.correctAnswer;
  } else if (question.type === 'truefalse') {
    isCorrect = (answer as boolean) === question.correctAnswer;
    correctDisplay = question.correctAnswer ? 'True' : 'False';
  } else if (question.type === 'fillblank') {
    const ansStr = (answer as string).toLowerCase();
    isCorrect = ansStr === question.correctAnswer.toLowerCase();
    correctDisplay = question.correctAnswer;
  }
  
  // show feedback message + explanation
  const explanation = question.explanation;
  if (isCorrect) {
    showFeedbackMessage(`✅ Correct! ${explanation}`, true, null);
  } else {
    let correctText = typeof correctDisplay === 'boolean' ? (correctDisplay ? 'True' : 'False') : correctDisplay;
    showFeedbackMessage(`❌ Incorrect. ${explanation} (Correct answer: ${correctText})`, false, correctText);
  }
  
  // stop timer and enable next button
  stopTimer();
  updateNextButtonState(true);
  
  // additional: if question is mcq/truefalse we mark selected button visually? optional but good UX
  highlightSelectedAnswer(question, answer);
}

// visually highlight selected answer button (simple)
function highlightSelectedAnswer(question: Question, givenAnswer: string | boolean): void {
  const btns = document.querySelectorAll('.answer-btn');
  if (!btns.length) return;
  
  btns.forEach(btn => {
    const btnText = btn.textContent;
    if (question.type === 'mcq') {
      if (btnText === givenAnswer) {
        btn.classList.add('selected-answer');
        btn.style.background = '#dbeafe';
        btn.style.borderColor = '#3b82f6';
      }
    } else if (question.type === 'truefalse') {
      const boolGiven = givenAnswer === true ? 'True' : 'False';
      if (btnText === boolGiven) {
        btn.style.background = '#dbeafe';
        btn.style.borderColor = '#3b82f6';
      }
    }
  });
}

function showFeedbackMessage(msg: string, isCorrect: boolean, _correctAns: string | null): void {
  const feedbackDiv = document.getElementById('feedbackArea');
  if (!feedbackDiv) return;
  feedbackDiv.innerHTML = `<span>${msg}</span>`;
  feedbackDiv.className = `feedback ${isCorrect ? 'correct-feedback' : 'wrong-feedback'}`;
}

function showPersistedFeedback(question: Question, savedAnswer: string | boolean): void {
  // when revisit already answered question (e.g., not needed but for consistency)
  let isCorrect = false;
  if (question.type === 'mcq') isCorrect = savedAnswer === question.correctAnswer;
  else if (question.type === 'truefalse') isCorrect = savedAnswer === question.correctAnswer;
  else if (question.type === 'fillblank') isCorrect = (savedAnswer as string).toLowerCase() === question.correctAnswer.toLowerCase();
  const explanation = question.explanation;
  if (isCorrect) showFeedbackMessage(`✅ Correct! ${explanation}`, true, null);
  else showFeedbackMessage(`❌ Previously answered. ${explanation}`, false, null);
}

function disableAllAnswerBtns(container: HTMLElement): void {
  const btns = container.querySelectorAll('.answer-btn, .fill-submit');
  btns.forEach(btn => {
    (btn as HTMLButtonElement).disabled = true;
  });
  const inputs = container.querySelectorAll('.fill-input');
  inputs.forEach(inp => {
    (inp as HTMLInputElement).disabled = true;
  });
}

function lockQuestionAfterAnswer(): void {
  const container = document.getElementById('answerArea');
  if (container) disableAllAnswerBtns(container);
  stopTimer();
  updateNextButtonState(true);
}

// timer management
function resetAndStartTimer(): void {
  stopTimer();
  timeLeft = 18;
  const timerEl = document.getElementById('timerDisplay');
  if (timerEl) timerEl.textContent = `⏱️ ${timeLeft}s`;
  startTimer();
}

function startTimer(): void {
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = window.setInterval(() => {
    if (quizFinished) return;
    if (answerLock) return; // already answered
    if (timeLeft <= 1) {
      // time's up without answer
      if (timerInterval) clearInterval(timerInterval);
      if (!answerLock && userAnswers[currentIndex] === null) {
        // auto fail
        const currentQ = questions[currentIndex];
        handleTimeOut(currentQ);
      }
    } else {
      timeLeft--;
      const timerDisplay = document.getElementById('timerDisplay');
      if (timerDisplay) timerDisplay.textContent = `⏱️ ${timeLeft}s`;
    }
  }, 1000);
}

function handleTimeOut(question: Question): void {
  if (answerLock) return;
  answerLock = true;
  userAnswers[currentIndex] = null;  // no answer given
  const explanation = question.explanation;
  let correctAnswerMsg = '';
  if (question.type === 'mcq') correctAnswerMsg = question.correctAnswer;
  else if (question.type === 'truefalse') correctAnswerMsg = question.correctAnswer ? 'True' : 'False';
  else correctAnswerMsg = question.correctAnswer;
  showFeedbackMessage(`⏰ Time's up! ${explanation} (Correct: ${correctAnswerMsg})`, false, correctAnswerMsg);
  stopTimer();
  updateNextButtonState(true);
  disableAllAnswerBtns(document.getElementById('answerArea')!);
}

function stopTimer(): void {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

function updateNextButtonState(enabled: boolean): void {
  const nextBtn = document.getElementById('nextButton') as HTMLButtonElement;
  if (nextBtn) nextBtn.disabled = !enabled;
  nextBtnEnabled = enabled;
}

// navigation & finish
function handleNext(): void {
  if (!nextBtnEnabled && userAnswers[currentIndex] === null) return;
  stopTimer();
  if (currentIndex + 1 < questions.length) {
    currentIndex++;
    renderApp();
  } else {
    finishQuizAndShowResults();
  }
}

function finishQuizAndShowResults(): void {
  quizFinished = true;
  stopTimer();
  let earnedScore = 0;
  const detailedResults: Array<{ question: Question; userAns: string | boolean | null; isCorrect: boolean; correctAnswerInfo: string }> = [];
  
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const userAns = userAnswers[i];
    let isCorrect = false;
    let correctDisplay = '';
    
    if (q.type === 'mcq') {
      isCorrect = userAns === q.correctAnswer;
      correctDisplay = q.correctAnswer;
    } else if (q.type === 'truefalse') {
      isCorrect = userAns === q.correctAnswer;
      correctDisplay = q.correctAnswer ? 'True' : 'False';
    } else if (q.type === 'fillblank') {
      const normalizedAns = typeof userAns === 'string' ? userAns.toLowerCase() : '';
      isCorrect = normalizedAns === q.correctAnswer.toLowerCase();
      correctDisplay = q.correctAnswer;
    }
    if (isCorrect) earnedScore += q.points;
    detailedResults.push({
      question: q,
      userAns: userAns,
      isCorrect,
      correctAnswerInfo: correctDisplay,
    });
  }
  
  // Render results with review
  const reviewHTML = detailedResults.map(res => {
    const userAnswerStr = (res.userAns === null ? '⏰ No answer' : 
                           (typeof res.userAns === 'boolean' ? (res.userAns ? 'True' : 'False') : `"${res.userAns}"`));
    const statusClass = res.isCorrect ? 'correct-review' : 'wrong-review';
    const statusIcon = res.isCorrect ? '✓' : '✗';
    return `
      <div class="review-item ${statusClass}">
        <strong>${escapeHtml(res.question.text)}</strong><br>
        <span>Your answer: ${escapeHtml(userAnswerStr)}</span><br>
        <span>Correct: ${escapeHtml(res.correctAnswerInfo)}</span><br>
        <small>📘 ${escapeHtml(res.question.explanation)}</small>
      </div>
    `;
  }).join('');
  
  const resultsHtml = `
    <div class="results-card">
      <h2>🏆 Quiz Completed</h2>
      <div class="score-board">Score: ${earnedScore} / ${totalPoints}</div>
      <div class="review-list">
        <h3 style="margin-bottom: 1rem;">📋 Detailed Review</h3>
        ${reviewHTML}
      </div>
      <button class="restart-btn" id="restartQuizBtn">⟳ Restart Quiz</button>
    </div>
  `;
  
  appContainer.innerHTML = resultsHtml;
  const restartBtn = document.getElementById('restartQuizBtn');
  if (restartBtn) restartBtn.addEventListener('click', () => resetAndRestart());
}

function resetAndRestart(): void {
  // full reset of state
  currentIndex = 0;
  userAnswers = new Array(questions.length).fill(null);
  quizFinished = false;
  answerLock = false;
  nextBtnEnabled = false;
  if (timerInterval) clearInterval(timerInterval);
  timeLeft = 18;
  renderApp();
}

// helper to escape HTML to avoid injection
function escapeHtml(str: string): string {
  if (!str) return '';
  return str.replace(/[&<>]/g, function(m) {
    if (m === '&') return '&amp;';
    if (m === '<') return '&lt;';
    if (m === '>') return '&gt;';
    return m;
  }).replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, function(c) {
    return c;
  });
}

// ---------- 5. Initialization ----------
document.addEventListener('DOMContentLoaded', () => {
  appContainer = document.getElementById('quizApp') as HTMLElement;
  if (!appContainer) throw new Error('Root container missing');
  renderApp();
});