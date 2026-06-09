// ============================================================
// 테트리스 핵심 데이터, 충돌 판정, 낙하, 키보드 조작, 렌더링
// ============================================================

// --- 보드 크기 상수 ---
const COLS = 10;   // 가로 칸 수
const ROWS = 20;   // 세로 칸 수
const CELL_SIZE = 30; // 한 칸의 픽셀 크기 (캔버스 300×600과 일치)

// --- DOM · 캔버스 초기화 ---
const canvas = document.getElementById('game-board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-board');
const nextCtx = nextCanvas.getContext('2d');
const scoreElement = document.getElementById('score');
const levelElement = document.getElementById('level');
const gameOverOverlay = document.getElementById('game-over-overlay');
const restartBtn = document.getElementById('restart-btn');

// 다음 블록 미리보기 캔버스 설정
const NEXT_CELL_SIZE = 20;
const NEXT_COLS = 4;
const NEXT_ROWS = 4;

// ============================================================
// (1) 10×20 보드 그리드
// ============================================================

/**
 * 빈 보드를 생성한다.
 * 각 칸은 null(비어 있음) 또는 색상 문자열(고정된 블록)을 저장한다.
 * @returns {Array<Array<string|null>>}
 */
function createEmptyBoard() {
  return Array.from({ length: ROWS }, () =>
    Array.from({ length: COLS }, () => null)
  );
}

// 현재 보드 상태 (아직 블록이 고정된 칸은 없음)
const board = createEmptyBoard();

// ============================================================
// (2) 7가지 테트로미노 정의 (모양 + 색상)
// ============================================================

/**
 * 테트로미노 종류별 정보
 * - shape: 2차원 배열. 1이면 블록이 있는 칸, 0이면 빈 칸
 * - color: 해당 블록의 색상 (클래식 테트리스 색상 기준)
 */
const TETROMINOES = {
  I: {
    shape: [
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    color: '#00f0f0', // 하늘색
  },
  O: {
    shape: [
      [1, 1],
      [1, 1],
    ],
    color: '#f0f000', // 노란색
  },
  T: {
    shape: [
      [0, 1, 0],
      [1, 1, 1],
      [0, 0, 0],
    ],
    color: '#a000f0', // 보라색
  },
  S: {
    shape: [
      [0, 1, 1],
      [1, 1, 0],
      [0, 0, 0],
    ],
    color: '#00f000', // 초록색
  },
  Z: {
    shape: [
      [1, 1, 0],
      [0, 1, 1],
      [0, 0, 0],
    ],
    color: '#f00000', // 빨간색
  },
  J: {
    shape: [
      [1, 0, 0],
      [1, 1, 1],
      [0, 0, 0],
    ],
    color: '#0000f0', // 파란색
  },
  L: {
    shape: [
      [0, 0, 1],
      [1, 1, 1],
      [0, 0, 0],
    ],
    color: '#f0a000', // 주황색
  },
};

/**
 * 주어진 모양을 보드 가로 중앙에 맞추기 위한 시작 열(column)을 계산한다.
 * @param {number[][]} shape - 테트로미노 모양 배열
 * @returns {number} 시작 열 인덱스
 */
function getSpawnCol(shape) {
  const shapeWidth = shape[0].length;
  return Math.floor((COLS - shapeWidth) / 2);
}

// 테트로미노 종류 목록 (랜덤 스폰용)
const PIECE_TYPES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

/**
 * 랜덤 테트로미노 타입을 반환한다.
 * @returns {string}
 */
function getRandomType() {
  return PIECE_TYPES[Math.floor(Math.random() * PIECE_TYPES.length)];
}

/**
 * 타입에 해당하는 테트로미노 데이터를 생성한다. (위치 정보 없음)
 * @param {string} [type] - 지정하지 않으면 랜덤
 * @returns {{ type: string, shape: number[][], color: string }}
 */
function createPieceData(type = getRandomType()) {
  const { shape, color } = TETROMINOES[type];

  return {
    type,
    shape: shape.map((row) => [...row]),
    color,
  };
}

/**
 * 테트로미노 데이터를 맨 위 중앙에 배치한 활성 블록으로 변환한다.
 * @param {{ type: string, shape: number[][], color: string }} pieceData
 * @returns {{ type: string, shape: number[][], color: string, row: number, col: number }}
 */
function activatePiece(pieceData) {
  return {
    type: pieceData.type,
    shape: pieceData.shape.map((row) => [...row]),
    color: pieceData.color,
    row: 0,
    col: getSpawnCol(pieceData.shape),
  };
}

// 현재 떨어지는 블록 · 다음 블록 대기열
let nextPiece = createPieceData();
let currentPiece = activatePiece(nextPiece);
nextPiece = createPieceData();

// 낙하 속도 (레벨에 따라 변함)
const BASE_DROP_INTERVAL = 500;  // 레벨 1 기본 간격 (ms)
const MIN_DROP_INTERVAL = 100;   // 최대 속도 하한
const LEVEL_SPEED_STEP = 40;     // 레벨당 감소량 (ms)
const SCORE_PER_LEVEL = 500;     // 레벨업에 필요한 점수

// 게임 상태
let isGameOver = false;
let dropTimerId = null;

// 점수 (지운 줄 수에 따라 가산)
let score = 0;

/** @type {Record<number, number>} 한 번에 지운 줄 수별 점수 */
const LINE_SCORES = {
  1: 100,
  2: 300,
  3: 500,
  4: 800,
};

// ============================================================
// 충돌 판정
// ============================================================

/**
 * 보드 경계를 벗어났는지 판정한다.
 * @param {number} col - 열
 * @param {number} row - 행
 * @returns {boolean} 경계 밖이면 true
 */
function isOutOfBounds(col, row) {
  return col < 0 || col >= COLS || row < 0 || row >= ROWS;
}

/**
 * 해당 칸에 이미 고정된 블록이 있는지 판정한다.
 * 호출 전에 좌표가 보드 안인지 확인하는 것이 좋다.
 * @param {number} col - 열
 * @param {number} row - 행
 * @returns {boolean} 고정 블록이 있으면 true
 */
function isBlockedByPlacedCell(col, row) {
  return board[row][col] !== null;
}

/**
 * 테트로미노의 각 칸을 검사해 보드 경계·고정 블록과 충돌하는지 판정한다.
 * @param {{ shape: number[][] }} piece - 검사할 테트로미노
 * @param {number} row - 배치할 시작 행
 * @param {number} col - 배치할 시작 열
 * @returns {boolean} 충돌하면 true
 */
function collides(piece, row, col) {
  const { shape } = piece;

  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (shape[r][c] !== 1) continue;

      const boardCol = col + c;
      const boardRow = row + r;

      // 보드 경계 충돌
      if (isOutOfBounds(boardCol, boardRow)) {
        return true;
      }

      // 고정된 블록과의 충돌
      if (isBlockedByPlacedCell(boardCol, boardRow)) {
        return true;
      }
    }
  }

  return false;
}

// ============================================================
// 블록 고정 · 낙하 · 스폰
// ============================================================

/**
 * 현재 테트로미노를 보드에 고정한다.
 * shape에서 1인 칸마다 보드에 색상을 기록한다.
 * @param {{ shape: number[][], color: string, row: number, col: number }} piece
 */
function lockPiece(piece) {
  const { shape, color, row: startRow, col: startCol } = piece;

  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (shape[r][c] === 1) {
        board[startRow + r][startCol + c] = color;
      }
    }
  }
}

// ============================================================
// 줄 삭제 · 점수
// ============================================================

/**
 * 한 행이 가득 찼는지 검사한다.
 * @param {number} row - 검사할 행 인덱스
 * @returns {boolean}
 */
function isRowFull(row) {
  return board[row].every((cell) => cell !== null);
}

/**
 * 가득 찬 줄을 모두 삭제하고 위 블록을 아래로 내린다.
 * 동시에 여러 줄이 지워질 수 있다.
 * @returns {number} 이번에 지운 줄 수
 */
function clearLines() {
  const remainingRows = [];

  for (let row = 0; row < ROWS; row++) {
    if (!isRowFull(row)) {
      remainingRows.push(board[row]);
    }
  }

  const linesCleared = ROWS - remainingRows.length;

  // 삭제된 줄 수만큼 맨 위에 빈 행을 추가해 보드 크기를 유지한다
  while (remainingRows.length < ROWS) {
    remainingRows.unshift(Array.from({ length: COLS }, () => null));
  }

  for (let row = 0; row < ROWS; row++) {
    board[row] = remainingRows[row];
  }

  return linesCleared;
}

/**
 * 현재 점수에 따른 레벨을 계산한다.
 * @returns {number}
 */
function getLevel() {
  return Math.floor(score / SCORE_PER_LEVEL) + 1;
}

/**
 * 현재 레벨에 맞는 자동 낙하 간격을 반환한다.
 * 레벨이 올라갈수록 간격이 짧아져 더 빠르게 낙하한다.
 * @returns {number} 밀리초
 */
function getDropInterval() {
  const level = getLevel();
  return Math.max(
    MIN_DROP_INTERVAL,
    BASE_DROP_INTERVAL - (level - 1) * LEVEL_SPEED_STEP
  );
}

/**
 * 지운 줄 수에 따라 점수를 더하고 화면·낙하 속도를 갱신한다.
 * @param {number} linesCleared - 이번에 지운 줄 수 (0~4)
 */
function addLineClearScore(linesCleared) {
  if (linesCleared <= 0) return;

  const points = LINE_SCORES[linesCleared];
  if (points === undefined) return;

  const prevLevel = getLevel();
  score += points;
  updateStatsDisplay();

  // 레벨이 오르면 낙하 타이머를 새 속도로 재시작한다
  if (getLevel() !== prevLevel && !isGameOver) {
    startDropTimer();
  }
}

/**
 * 점수·레벨 표시를 갱신한다.
 */
function updateStatsDisplay() {
  scoreElement.textContent = String(score);
  levelElement.textContent = String(getLevel());
}

/**
 * 보드를 빈 상태로 초기화한다.
 */
function resetBoard() {
  const emptyBoard = createEmptyBoard();
  for (let row = 0; row < ROWS; row++) {
    board[row] = emptyBoard[row];
  }
}

/**
 * 자동 낙하 타이머를 시작한다.
 */
function startDropTimer() {
  stopDropTimer();
  dropTimerId = setInterval(dropPiece, getDropInterval());
}

/**
 * 자동 낙하 타이머를 멈춘다.
 */
function stopDropTimer() {
  if (dropTimerId !== null) {
    clearInterval(dropTimerId);
    dropTimerId = null;
  }
}

/**
 * 게임 오버 상태로 전환하고 낙하를 멈춘다.
 */
function triggerGameOver() {
  isGameOver = true;
  stopDropTimer();
  gameOverOverlay.classList.remove('hidden');
}

/**
 * 현재 블록을 고정하고, 줄 삭제·점수 반영 후 새 블록을 스폰한다.
 * 스폰 위치에 공간이 없으면 게임 오버 처리한다.
 */
function lockAndSpawn() {
  lockPiece(currentPiece);

  const linesCleared = clearLines();
  addLineClearScore(linesCleared);

  // 대기 중이던 다음 블록을 현재 블록으로, 새 다음 블록을 준비한다
  currentPiece = activatePiece(nextPiece);
  nextPiece = createPieceData();
  drawNextPreview();

  if (collides(currentPiece, currentPiece.row, currentPiece.col)) {
    triggerGameOver();
  }
}

/**
 * 보드·점수를 초기화하고 게임을 새로 시작한다.
 */
function restartGame() {
  isGameOver = false;
  resetBoard();
  score = 0;
  updateStatsDisplay();
  nextPiece = createPieceData();
  currentPiece = activatePiece(nextPiece);
  nextPiece = createPieceData();
  gameOverOverlay.classList.add('hidden');
  draw();
  drawNextPreview();
  startDropTimer();
}

/**
 * 테트로미노를 지정한 방향으로 이동 시도한다.
 * @param {number} dCol - 열 이동량 (음수: 왼쪽, 양수: 오른쪽)
 * @param {number} dRow - 행 이동량 (양수: 아래)
 * @returns {boolean} 이동에 성공하면 true
 */
function movePiece(dCol, dRow) {
  const newCol = currentPiece.col + dCol;
  const newRow = currentPiece.row + dRow;

  if (!collides(currentPiece, newRow, newCol)) {
    currentPiece.col = newCol;
    currentPiece.row = newRow;
    return true;
  }

  return false;
}

/**
 * 블록을 한 칸 아래로 이동 시도한다.
 * 더 이상 내려갈 수 없으면 현재 위치에 고정하고 새 블록을 스폰한다.
 */
function dropPiece() {
  if (isGameOver) return;

  if (!movePiece(0, 1)) {
    lockAndSpawn();
  }

  draw();
}

/**
 * 2차원 배열(shape)을 시계 방향으로 90도 회전한다.
 * @param {number[][]} matrix
 * @returns {number[][]}
 */
function rotateClockwise(matrix) {
  const rows = matrix.length;
  const cols = matrix[0].length;
  const rotated = Array.from({ length: cols }, () => Array(rows).fill(0));

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      rotated[c][rows - 1 - r] = matrix[r][c];
    }
  }

  return rotated;
}

/**
 * 현재 블록을 시계 방향으로 회전 시도한다.
 * 벽이나 고정 블록에 막히면 회전을 취소한다. (벽 차기 없음)
 * @returns {boolean} 회전에 성공하면 true
 */
function tryRotatePiece() {
  const originalShape = currentPiece.shape;
  const rotatedShape = rotateClockwise(originalShape);

  currentPiece.shape = rotatedShape;

  if (collides(currentPiece, currentPiece.row, currentPiece.col)) {
    // 충돌 시 원래 모양으로 되돌린다
    currentPiece.shape = originalShape;
    return false;
  }

  return true;
}

/**
 * 아래 화살표 — 한 칸 빠르게 내린다 (soft drop).
 * 바닥·블록에 닿으면 고정된다.
 */
function softDrop() {
  dropPiece();
}

/**
 * 스페이스바 — 즉시 바닥까지 떨어뜨린 뒤 고정한다 (hard drop).
 */
function hardDrop() {
  while (movePiece(0, 1)) {
    // 충돌할 때까지 연속 낙하
  }

  lockAndSpawn();
  draw();
}

// ============================================================
// 키보드 조작
// ============================================================

/**
 * 키 입력에 따라 블록을 조작한다.
 * - ← / → : 좌우 이동
 * - ↓     : soft drop (한 칸 빠른 낙하)
 * - ↑     : 시계 방향 회전
 * - Space : hard drop (즉시 하강)
 */
function handleKeyDown(event) {
  if (isGameOver) return;

  switch (event.code) {
    case 'ArrowLeft':
      event.preventDefault();
      if (movePiece(-1, 0)) draw();
      break;

    case 'ArrowRight':
      event.preventDefault();
      if (movePiece(1, 0)) draw();
      break;

    case 'ArrowDown':
      event.preventDefault();
      softDrop();
      break;

    case 'ArrowUp':
      event.preventDefault();
      if (tryRotatePiece()) draw();
      break;

    case 'Space':
      event.preventDefault();
      hardDrop();
      break;

    default:
      break;
  }
}

document.addEventListener('keydown', handleKeyDown);

// ============================================================
// (3) draw() — 보드 그리드 + 현재 블록 렌더링
// ============================================================

/**
 * 그리드 좌표(col, row)를 캔버스 픽셀 좌표로 변환한다.
 * @param {number} col - 열 (0 ~ COLS-1)
 * @param {number} row - 행 (0 ~ ROWS-1)
 * @returns {{ x: number, y: number }}
 */
function gridToPixel(col, row) {
  return {
    x: col * CELL_SIZE,
    y: row * CELL_SIZE,
  };
}

/**
 * 한 칸을 지정된 색으로 채운다.
 * 칸 사이에 1px 여백을 두어 블록이 구분되도록 한다.
 * @param {number} col - 열
 * @param {number} row - 행
 * @param {string} color - 채울 색상
 */
function drawCell(col, row, color) {
  const { x, y } = gridToPixel(col, row);
  const padding = 1;

  ctx.fillStyle = color;
  ctx.fillRect(
    x + padding,
    y + padding,
    CELL_SIZE - padding * 2,
    CELL_SIZE - padding * 2
  );
}

/**
 * 보드 배경과 격자선을 그린다.
 */
function drawGrid() {
  // 배경 (검은색)
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // 격자선 (어두운 회색)
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 1;

  // 세로선
  for (let col = 0; col <= COLS; col++) {
    const x = col * CELL_SIZE;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }

  // 가로선
  for (let row = 0; row <= ROWS; row++) {
    const y = row * CELL_SIZE;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }
}

/**
 * 보드에 이미 고정된 블록들을 그린다.
 * (현재는 모두 비어 있지만, 이후 블록이 쌓이면 이 함수가 표시한다)
 */
function drawBoard() {
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const cell = board[row][col];
      if (cell !== null) {
        drawCell(col, row, cell);
      }
    }
  }
}

/**
 * 현재 떨어지는(또는 대기 중인) 테트로미노를 그린다.
 * @param {{ shape: number[][], color: string, row: number, col: number }} piece
 */
function drawPiece(piece) {
  const { shape, color, row: startRow, col: startCol } = piece;

  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      // shape 배열에서 1인 칸만 실제 블록으로 그린다
      if (shape[r][c] === 1) {
        drawCell(startCol + c, startRow + r, color);
      }
    }
  }
}

/**
 * 다음 블록 미리보기 캔버스에 한 칸을 그린다.
 * @param {CanvasRenderingContext2D} context
 * @param {number} col
 * @param {number} row
 * @param {string} color
 */
function drawNextCell(context, col, row, color) {
  const padding = 1;
  const x = col * NEXT_CELL_SIZE;
  const y = row * NEXT_CELL_SIZE;

  context.fillStyle = color;
  context.fillRect(
    x + padding,
    y + padding,
    NEXT_CELL_SIZE - padding * 2,
    NEXT_CELL_SIZE - padding * 2
  );
}

/**
 * 다음 블록 미리보기를 그린다.
 * 4×4 영역 중앙에 다음 테트로미노를 배치한다.
 */
function drawNextPreview() {
  nextCtx.fillStyle = '#000';
  nextCtx.fillRect(0, 0, nextCanvas.width, nextCanvas.height);

  const { shape, color } = nextPiece;
  const shapeWidth = shape[0].length;
  const shapeHeight = shape.length;
  const offsetCol = Math.floor((NEXT_COLS - shapeWidth) / 2);
  const offsetRow = Math.floor((NEXT_ROWS - shapeHeight) / 2);

  for (let r = 0; r < shapeHeight; r++) {
    for (let c = 0; c < shapeWidth; c++) {
      if (shape[r][c] === 1) {
        drawNextCell(nextCtx, offsetCol + c, offsetRow + r, color);
      }
    }
  }
}

/**
 * 전체 화면을 다시 그린다.
 * 1) 격자 배경 → 2) 고정된 블록 → 3) 현재 블록 순서로 렌더링
 */
function draw() {
  drawGrid();
  drawBoard();

  // 게임 오버 시 떨어지는 블록은 그리지 않는다
  if (!isGameOver) {
    drawPiece(currentPiece);
  }
}

restartBtn.addEventListener('click', restartGame);

// 최초 1회 렌더링 후, 레벨에 맞는 간격으로 자동 낙하 시작
updateStatsDisplay();
draw();
drawNextPreview();
startDropTimer();
