// 1. ตั้งค่าการเชื่อมต่อ BACK-END ของอาจารย์
const CONFIG = {
  USE_MOCK_DATA: true, // เปลี่ยนเป็น false เมื่อพร้อมต่อกับเซิร์ฟเวอร์อาจารย์
  GET_EXAM_URL: 'http://192.168.1.100:3000/api/exam',             // API ดึงโจทย์ข้อสอบ
  CHECK_STATUS_URL: 'http://192.168.1.100:3000/api/check-status', // API เช็กว่าเคยส่งข้อสอบหรือยัง
  SUBMIT_EXAM_URL: 'http://192.168.1.100:3000/api/submit'         // API ส่งคำตอบไปให้อาจารย์ตรวจ
};

const STORAGE_KEY = 'kiosk_submitted_students';

// ชุดข้อสอบจำลองสำหรับทดสอบระบบ
const MOCK_EXAM = {
  examId: 'EXAM-2026-01',
  title: 'แบบทดสอบวิชา ระบบปฏิบัติการและเครือข่ายคอมพิวเตอร์',
  durationMinutes: 15,
  questions: [
    {
      id: 'q1',
      question: '1. โหมดการทำงานที่ล็อกหน้าจอให้แสดงผลเฉพาะโปรแกรมเดียวโดยไม่แสดงแถบเมนูของระบบปฏิบัติการ เรียกว่าอะไร?',
      choices: ['Kiosk Mode', 'Safe Mode', 'Recovery Mode', 'Bridge Mode']
    },
    {
      id: 'q2',
      question: '2. คำสั่งใดใน Linux ที่ใช้สำหรับเริ่มต้นทำงานระบบกราฟิก (X Window System) จากหน้าจอ Command Line?',
      choices: ['systemctl reboot', 'startx', 'apt update', 'ifconfig']
    },
    {
      id: 'q3',
      question: '3. โปรโตคอลใดที่ใช้สำหรับการโอนย้ายไฟล์อย่างปลอดภัยผ่านเครือข่ายโดยอาศัยช่องทางของ SSH?',
      choices: ['HTTP', 'Telnet', 'SCP', 'DHCP']
    },
    {
      id: 'q4',
      question: '4. ใน JavaScript ฟังก์ชันมาตรฐานใดที่ใช้สำหรับส่งคำขอ (Request) ไปดึงข้อมูลจาก Back-end API?',
      choices: ['fetch()', 'alert()', 'parseInt()', 'querySelector()']
    },
    {
      id: 'q5',
      question: '5. HTTP Method ใดที่นิยมใช้สำหรับการส่งข้อมูลคำตอบจากฟอร์มไปยังเซิร์ฟเวอร์เพื่อบันทึกผล?',
      choices: ['GET', 'POST', 'HEAD', 'OPTIONS']
    }
  ]
};

let currentExam = null;
let userAnswers = {};
let timerInterval = null;
let autoResetInterval = null;
let secondsRemaining = 0;

// 2. โหลดข้อมูลชุดข้อสอบเมื่อเปิดหน้าเว็บ
async function loadExam() {
  const statusBadge = document.getElementById('connection-status');

  if (CONFIG.USE_MOCK_DATA) {
    currentExam = MOCK_EXAM;
    statusBadge.className = 'badge';
    statusBadge.innerText = '🟡 โหมดทดสอบข้อสอบ (Mock Data)';
    updateExamHeader();
    return;
  }

  try {
    const response = await fetch(CONFIG.GET_EXAM_URL);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    currentExam = await response.json();
    statusBadge.className = 'badge online';
    statusBadge.innerText = '🟢 เชื่อมต่อคลังข้อสอบสำเร็จ';
    updateExamHeader();
  } catch (error) {
    statusBadge.className = 'badge offline';
    statusBadge.innerText = '🔴 เชื่อมต่อเซิร์ฟเวอร์ไม่ได้';
    document.getElementById('start-btn').disabled = true;
    showToast(`ไม่สามารถโหลดข้อสอบได้: ${error.message}`, 'error');
  }
}

function updateExamHeader() {
  if (!currentExam) return;
  document.getElementById('exam-title-display').innerText = currentExam.title;
  const qCount = currentExam.questions ? currentExam.questions.length : 0;
  const mins = currentExam.durationMinutes || 30;
  document.getElementById('exam-info-display').innerText =
    `จำนวนทั้งหมด ${qCount} ข้อ | เวลาในการทำข้อสอบ ${mins} นาที — กรุณากรอกข้อมูลด้านล่างเพื่อเริ่มสอบ`;
}

// 3. ตรวจสอบสิทธิ์และเริ่มทำข้อสอบ
async function startExam(event) {
  event.preventDefault();
  if (!currentExam || !currentExam.questions) return;

  const studentId = document.getElementById('student-id').value.trim();
  const studentName = document.getElementById('student-name').value.trim();
  const startBtn = document.getElementById('start-btn');
   
  // รองรับรหัสนักศึกษาทั้งแบบตัวเลขล้วน และแบบมีขีดกลาง เช่น 65002100036-1
  if (!/^[0-9]+(-[0-9]+)?$/.test(studentId)) {
    showToast('รูปแบบรหัสนักศึกษาไม่ถูกต้อง (เช่น 65002100036-1)', 'error');
    return;
  }
  if (!/[a-zA-Z\u0E01-\u0E3A\u0E40-\u0E4E]/.test(studentName) || /[^a-zA-Z\u0E01-\u0E3A\u0E40-\u0E4E\s.]/.test(studentName)) {
    showToast('ชื่อ - นามสกุลต้องเป็นตัวอักษรเท่านั้น', 'error');
    return;
  }  
  
  startBtn.disabled = true;
  startBtn.innerText = 'กำลังตรวจสอบสิทธิ์การเข้าสอบ...';

  try {
    // 1) ตรวจสอบจากประวัติในเครื่อง (Local Storage)
    const localRecord = getLocalSubmission(currentExam.examId, studentId);
    if (localRecord) {
      showAlreadySubmittedScreen(studentId, studentName, localRecord.submittedAt);
      return;
    }

    // 2) ตรวจสอบจากเซิร์ฟเวอร์ Back-end ของอาจารย์ (กรณีต่อ API จริง)
    if (!CONFIG.USE_MOCK_DATA) {
      const checkUrl = `${CONFIG.CHECK_STATUS_URL}?examId=${encodeURIComponent(currentExam.examId)}&studentId=${encodeURIComponent(studentId)}`;
      const response = await fetch(checkUrl);

      if (response.status === 409) {
        showAlreadySubmittedScreen(studentId, studentName, null);
        return;
      }

      if (response.ok) {
        const statusData = await response.json();
        if (statusData.alreadySubmitted || statusData.submitted) {
          showAlreadySubmittedScreen(studentId, studentName, statusData.submittedAt);
          return;
        }
      }
    }

    // ผ่านการตรวจสอบ -> เข้าสู่หน้าทำข้อสอบ
    userAnswers = {};
    document.getElementById('sticky-student-info').innerText = `ผู้เข้าสอบ: ${studentId} ${studentName}`;

    renderQuestions();
    updateProgress();

    document.getElementById('screen-login').classList.add('hidden');
    document.getElementById('screen-exam').classList.remove('hidden');
    window.scrollTo(0, 0);

    startTimer((currentExam.durationMinutes || 30) * 60);
  } catch (error) {
    showToast(`ไม่สามารถตรวจสอบสิทธิ์ได้: ${error.message}`, 'error');
  } finally {
    startBtn.disabled = false;
    startBtn.innerText = 'เริ่มทำข้อสอบ';
  }
}

// แสดงหน้าจอแจ้งเตือนเมื่อพบรหัสนักศึกษาที่ส่งข้อสอบไปแล้ว
function showAlreadySubmittedScreen(studentId, studentName, submittedAt) {
  document.getElementById('blocked-student-info').innerText = `รหัสนักศึกษา: ${studentId} — ${studentName}`;
  document.getElementById('blocked-detail').innerText = submittedAt
    ? `บันทึกการส่งคำตอบไว้เมื่อ: ${submittedAt}`
    : 'ระบบพบประวัติการส่งคำตอบของรหัสนักศึกษานี้ในฐานข้อมูลแล้ว';

  document.getElementById('screen-login').classList.add('hidden');
  document.getElementById('screen-already-submitted').classList.remove('hidden');
  window.scrollTo(0, 0);

  startAutoResetCountdown(10, 'blocked-reset-countdown');
}

// 4. สร้างการ์ดคำถามและบันทึกตัวเลือก
function renderQuestions() {
  const container = document.getElementById('questions-container');
  container.innerHTML = currentExam.questions.map((q, qIndex) => {
    const qId = q.id || `q_${qIndex}`;
    const choicesHtml = q.choices.map((choiceText, cIndex) => `
      <label class="choice-item" id="label_${qId}_${cIndex}" onclick="selectOption('${qId}', ${cIndex})">
        <input type="radio" name="question_${qId}" value="${cIndex}">
        <span>${escapeHTML(choiceText)}</span>
      </label>
    `).join('');

    return `
      <div class="form-card">
        <div class="question-title">${escapeHTML(q.question)}</div>
        <div>${choicesHtml}</div>
      </div>
    `;
  }).join('');
}

function selectOption(qId, choiceIndex) {
  userAnswers[qId] = choiceIndex;

  const qObj = currentExam.questions.find((q, idx) => (q.id || `q_${idx}`) === qId);
  if (qObj) {
    qObj.choices.forEach((_, idx) => {
      const labelEl = document.getElementById(`label_${qId}_${idx}`);
      if (labelEl) {
        labelEl.classList.toggle('selected', idx === choiceIndex);
      }
    });
  }
  updateProgress();
}

function updateProgress() {
  const total = currentExam.questions.length;
  const answered = Object.keys(userAnswers).length;
  document.getElementById('progress-display').innerText = `ทำไปแล้ว ${answered} / ${total} ข้อ`;
}

// 5. ระบบจับเวลาสอบ
function startTimer(totalSeconds) {
  clearInterval(timerInterval);
  secondsRemaining = totalSeconds;
  updateTimerUI();

  timerInterval = setInterval(() => {
    secondsRemaining--;
    updateTimerUI();

    if (secondsRemaining <= 0) {
      clearInterval(timerInterval);
      showToast('หมดเวลาทำข้อสอบ ระบบกำลังส่งคำตอบอัตโนมัติ', 'error');
      submitExam();
    }
  }, 1000);
}

function updateTimerUI() {
  const mins = Math.floor(secondsRemaining / 60);
  const secs = secondsRemaining % 60;
  const timerBox = document.getElementById('timer-display');
  timerBox.innerText = `เวลา ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  timerBox.classList.toggle('urgent', secondsRemaining <= 60);
}

// 6. ส่งคำตอบไปให้อาจารย์และบันทึกล็อกสิทธิ์การสอบซ้ำ
function openConfirmModal() {
  const total = currentExam.questions.length;
  const answered = Object.keys(userAnswers).length;
  const warningEl = document.getElementById('unanswered-warning');

  if (answered < total) {
    warningEl.innerText = `⚠️ คุณยังทำข้อสอบไม่ครบ (เหลืออีก ${total - answered} ข้อที่ยังไม่ได้ตอบ)`;
  } else {
    warningEl.innerText = '';
  }
  document.getElementById('confirm-modal').classList.add('show');
}

function closeConfirmModal() {
  document.getElementById('confirm-modal').classList.remove('show');
}

async function submitExam() {
  closeConfirmModal();
  clearInterval(timerInterval);

  const studentId = document.getElementById('student-id').value.trim();
  const studentName = document.getElementById('student-name').value.trim();
  const submitTime = new Date().toLocaleString('th-TH');
  const answeredCount = Object.keys(userAnswers).length;
  const totalCount = currentExam.questions.length;

  const payload = {
    examId: currentExam.examId,
    studentId: studentId,
    studentName: studentName,
    answers: userAnswers,
    submittedAt: new Date().toISOString()
  };

  if (!CONFIG.USE_MOCK_DATA) {
    try {
      const response = await fetch(CONFIG.SUBMIT_EXAM_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (response.status === 409) {
        saveLocalSubmission(currentExam.examId, studentId, studentName, submitTime);
        document.getElementById('screen-exam').classList.add('hidden');
        showAlreadySubmittedScreen(studentId, studentName, submitTime);
        return;
      }

      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } catch (error) {
      showToast(`ส่งคำตอบไม่สำเร็จ: ${error.message}`, 'error');
      return;
    }
  }

  // บันทึกประวัติลงเครื่องว่าส่งคำตอบแล้ว
  saveLocalSubmission(currentExam.examId, studentId, studentName, submitTime);

  // แสดงหน้าจอยืนยันการส่ง
  document.getElementById('result-student-info').innerText = `ผู้เข้าสอบ: ${studentId} — ${studentName}`;
  document.getElementById('result-summary-text').innerText =
    `ส่งคำตอบจำนวน ${answeredCount} จาก ${totalCount} ข้อ เรียบร้อยแล้ว (รอประกาศผลคะแนนจากอาจารย์)`;
  document.getElementById('result-detail').innerText = `บันทึกข้อมูลเมื่อ: ${submitTime}`;

  document.getElementById('screen-exam').classList.add('hidden');
  document.getElementById('screen-result').classList.remove('hidden');
  window.scrollTo(0, 0);

  startAutoResetCountdown(15, 'auto-reset-countdown');
}


// 7. จัดการ Local Storage และรีเซ็ตหน้าจอ Kiosk
function saveLocalSubmission(examId, studentId, studentName, submittedAt) {
  try {
    const records = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    records[`${examId}_${studentId}`] = { studentName, submittedAt };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch (e) {
    console.warn('Local storage unavailable:', e);
  }
}

function getLocalSubmission(examId, studentId) {
  try {
    const records = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return records[`${examId}_${studentId}`] || null;
  } catch (e) {
    return null;
  }
}

function startAutoResetCountdown(seconds, elementId) {
  clearInterval(autoResetInterval);
  let left = seconds;
  const countdownEl = document.getElementById(elementId);
  if (countdownEl) {
    countdownEl.innerText = `หน้าจอจะกลับสู่หน้าลงทะเบียนอัตโนมัติใน ${left} วินาที`;
  }

  autoResetInterval = setInterval(() => {
    left--;
    if (left <= 0) {
      resetKiosk();
    } else if (countdownEl) {
      countdownEl.innerText = `หน้าจอจะกลับสู่หน้าลงทะเบียนอัตโนมัติใน ${left} วินาที`;
    }
  }, 1000);
}

function resetKiosk() {
  clearInterval(autoResetInterval);
  document.getElementById('student-id').value = '';
  document.getElementById('student-name').value = '';
  userAnswers = {};
  document.getElementById('screen-result').classList.add('hidden');
  document.getElementById('screen-already-submitted').classList.add('hidden');
  document.getElementById('screen-login').classList.remove('hidden');
  window.scrollTo(0, 0);
}

function showToast(message, type = 'success') {
  const toast = document.getElementById('toast');
  toast.innerText = message;
  toast.className = `toast ${type}`;
  setTimeout(() => { toast.className = 'toast'; }, 3500);
}

function escapeHTML(str) {
  return String(str).replace(/[&<>'"]/g, tag => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
  }[tag]));
}

window.onload = loadExam;