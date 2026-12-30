export const LANGS = ['ko', 'en'];

const T = {
  ko: {
    title: 'New Year Lights - 드론을 타고 보는 새해 드론 쇼',
    sound: '소리', soundOn: '소리 켜짐', soundOff: '소리 꺼짐', switchTo: 'English',
    countdown: '{y}년까지 남은 시간', arrived: '{y}년이 왔습니다', days: 'D-{n}',
    joined: '{n}번째 드론이 합류했습니다', soon: '곧 자정입니다. 새해가 되면 이 소원을 씁니다.',
    place: '울산 간절곶 앞바다',
    wishLabel: '새해 소원', placeholder: '새해 소원을 써보세요',
    lead: '드론 {n}대가 씁니다. 눌러서 타보세요.',
    fly: '쇼 시작하기', planning: '비행 계획 세우는 중',
    board: '드론에 타기', aboard: '{n}번 드론에 탔습니다', boardThis: '{n}번 드론에 타기', hop: '다른 드론으로', alight: '내리기',
    beside: '바로 옆 드론', pace: '속도', height: '고도', lookRound: '끌어서 둘러보고, 다른 드론을 누르면 옮겨 탑니다.',
    pilot: '직접 조종하기', autopilot: '자동 비행으로', flying: '{n}번 드론을 조종하고 있습니다',
    keyboard: 'W A S D로 날고, E와 Q로 오르내립니다. 끌면 둘러보고, Shift를 누르면 빨라집니다.', thumbs: '살짝 밀면 천천히, 끝까지 밀면 빠르게 납니다.',
    yield: '천천히 날면 다들 비켜줍니다. 너무 빠르면 못 비킵니다.', stickL: '높이, 방향', stickR: '이동', swarm: '대형까지 {n} m',
    why: '왜 안 부딪히나요?', real: '진짜 드론으로 날리기',
    skip: '해돋이로 넘어가기', skipToWish: '소원으로 넘어가기', finish: '마치기',
    closest: '가장 가까운 두 대', limit: '안전 한계', speed: '{n}배속',
    hits: '추락한 드론 {n}대', chain: '그중 {n}대는 떨어지던 드론에 맞았습니다', fell: '타고 있던 드론이 추락했습니다', labSeen: '드론 {n}대', back: '돌아가기',
    giftFrom: '{from} 님이 보낸 새해 소원이 도착했습니다.', gift: '새해 소원이 도착했습니다.',
    giftHint: '열면 하늘의 숫자가 소원으로 바뀌고 소리가 켜집니다.', open: '소원 열어보기',
    letter: '편지로 보내기', letterTitle: '소원을 편지로 보내기', letterCard: '새해 소원이 도착했습니다', letterCardNote: '열면 드론들이 밤하늘에 소원을 씁니다.',
    letterSeen: '채팅방에는 이렇게만 보입니다. 소원은 열어야 나타납니다.', letterInside: '열면 드론들이 쓰는 말', letterTry: '받는 사람처럼 열어보기',
    doneTitle: '이 소원을 편지로 보내세요', doneNote: '미리보기에는 새해 숫자만 보이고, 소원은 열어야 나타납니다. 소원은 링크 안에만 담깁니다.',
    fromLabel: '보내는 사람', fromPlaceholder: '보내는 사람 (선택)',
    send: '링크 보내기', copy: '링크 복사', copied: '링크를 복사했습니다', copyFailed: '복사가 막혀 있습니다. 아래 링크를 길게 눌러 복사하세요.',
    video: '영상으로 저장', recording: '촬영 중 {n}%', videoDone: '영상을 저장했습니다', videoFailed: '이 브라우저는 영상 저장을 지원하지 않습니다.',
    again: '다시 보기', another: '다른 소원 쓰기', reply: '답장 쓰기',
    close: '닫기', defaultWish: '새해 복 많이 받으세요',
    shareText: '새해 소원을 편지로 띄웠어요. 열어보세요.',
    whyTitle: '왜 안 부딪히나요?',
    why1: '드론은 서로 똑같습니다. 그래서 두 대씩 짝지어 한 가지만 묻습니다. "목적지를 맞바꾸면 둘이 합쳐 더 짧게 날 수 있나?" 그렇다면 바꿉니다. 더 바꿀 짝이 없을 때까지 반복합니다.',
    why2: '그러면 놀라운 일이 생깁니다. 모두가 같은 박자로 직선 비행만 해도 어떤 두 대도 대형에서 지키는 간격의 71%(1/√2)보다 가까워질 수 없습니다. 피하는 동작이 없는 게 아니라, 피할 일이 없습니다.',
    whyTry: '점을 끌어보세요. 두 경로가 엇갈리려 하면 목적지가 저절로 바뀝니다.',
    whyDist: '가장 가까울 때 {d}, 보장 거리 {g}',
    why3: '쇼 한 편에서 확인하는 짝은 비행마다 {p}쌍입니다. 근사가 아니라 한 쌍씩 식으로 풀어 확인합니다.',
    whyRef: '원리: CAPT (Turpin, Michael, Kumar, IJRR 2014)',
    chaos: '계획 없이 날려보기', chaosNote: '목적지를 무작위로 나눠줍니다. 부딪힌 드론은 떨어지면서 다른 드론까지 칩니다.',
    fix: '다시 제대로 날리기',
    realTitle: '진짜 드론으로 날리기',
    real1: '하늘에 그린 비행은 7차 다항식이고, Crazyflie가 기체 안에서 계산하는 형식과 같습니다. 그래서 근사 없이 그대로 내보냅니다.',
    drones: '드론 수', spacing: '최소 간격', vmax: '최고 속도', words: '쓸 말', unitD: '{n}대', unitM: '{n} m', unitV: '{n} m/s',
    arena: '필요한 공간', time: '비행 시간', near: '가장 가까운 순간', memory: '궤적 메모리', memoryVal: '{a} / 31 조각',
    tooFew: '이 글자 수에는 드론이 적어 읽기 어렵습니다. {n}대 이상을 권합니다.', overflow: '궤적이 기체 메모리보다 깁니다. 드론 수를 바꿔보세요.',
    preview: '하늘에서 미리보기', download: 'Crazyswarm2 파일 받기', downloadBig: '{n}대 전체 쇼 CSV 받기 (Skybrush)', packing: '파일 만드는 중 {n}%', saved: '파일을 저장했습니다',
    warn: '이 비행 계획은 소프트웨어로만 검증했고, 아직 실제로 날려본 적은 없습니다. 시뮬레이션으로 먼저 확인하고 그물과 비상 정지를 갖춘 뒤에 비행하세요. 야외 군집 비행은 대부분의 나라에서 항공 당국의 승인이 필요합니다.',
    noGl: '이 브라우저에서는 하늘을 그릴 수 없습니다. 최신 Chrome, Safari, Edge, Firefox에서 열어주세요.',
    failed: '비행 계획을 세우지 못했습니다. 다시 시도해 주세요.', blank: '드론이 쓸 수 있는 글자를 입력하세요.',
  },
  en: {
    title: 'New Year Lights - a drone show you can ride in',
    sound: 'Sound', soundOn: 'Sound on', soundOff: 'Sound off', switchTo: '한국어',
    countdown: 'Until {y}', arrived: 'It is {y}', days: '{n} days',
    joined: 'Drone {n} has joined', soon: 'Almost midnight. The drones will write it as the year begins.',
    place: 'off Ganjeolgot, Korea',
    wishLabel: 'Your wish', placeholder: 'Write a New Year wish',
    lead: '{n} drones write it as you type. Tap one to ride it.',
    fly: 'Start the show', planning: 'Planning the flight',
    board: 'Ride a drone', aboard: 'You are on drone {n}', boardThis: 'Ride drone {n}', hop: 'Switch drones', alight: 'Get off',
    beside: 'Next drone', pace: 'Speed', height: 'Altitude', lookRound: 'Drag to look around. Tap another drone to jump to it.',
    pilot: 'Take the controls', autopilot: 'Back to autopilot', flying: 'You are flying drone {n}',
    keyboard: 'W A S D to fly, E and Q for up and down. Drag to look around, hold Shift to go fast.', thumbs: 'Push a little to fly gently, all the way to go fast.',
    yield: 'Fly gently and everyone makes way. Go too fast and they cannot.', stickL: 'Climb, turn', stickR: 'Move', swarm: 'Swarm, {n} m',
    why: 'Why don’t they collide?', real: 'Fly it with real drones',
    skip: 'On to the sunrise', skipToWish: 'On to the wish', finish: 'Finish',
    closest: 'Closest two drones', limit: 'Safe limit', speed: '{n}× speed',
    hits: '{n} drones down', chain: '{n} of them hit by one that was falling', fell: 'Your drone went down', labSeen: '{n} drones', back: 'Back',
    giftFrom: 'A New Year wish from {from} has arrived.', gift: 'A New Year wish has arrived.',
    giftHint: 'The number in the sky turns into the wish, with sound.', open: 'Open the wish',
    letter: 'Send as a letter', letterTitle: 'Send your wish as a letter', letterCard: 'A New Year wish has arrived', letterCardNote: 'Open it, and drones write it across the night sky.',
    letterSeen: 'This is all a chat will show. The wish appears once it is opened.', letterInside: 'What the drones will write', letterTry: 'Open it as they would',
    doneTitle: 'Send this wish as a letter', doneNote: 'The preview shows only the new year. The wish appears once the link is opened, and lives only inside the link.',
    fromLabel: 'From', fromPlaceholder: 'From (optional)',
    send: 'Send link', copy: 'Copy link', copied: 'Link copied', copyFailed: 'Copying is blocked here. Press and hold the link below to copy it.',
    video: 'Save as video', recording: 'Filming {n}%', videoDone: 'Video saved', videoFailed: 'This browser cannot save video.',
    again: 'Watch again', another: 'Write another wish', reply: 'Write one back',
    close: 'Close', defaultWish: 'Happy New Year',
    shareText: 'I sent you a New Year wish. Open it.',
    whyTitle: 'Why don’t they collide?',
    why1: 'Drones are interchangeable. So for every pair we ask one question: would these two fly less, together, if they swapped destinations? If yes, swap them. Repeat until nobody wants to swap.',
    why2: 'Then something remarkable happens. Everyone can simply fly a straight line on the same beat, and no two drones can ever get closer than 71% (1/√2) of the gap they keep in formation. They are not dodging each other. There is nothing to dodge.',
    whyTry: 'Drag the dots. When two paths are about to cross, the destinations swap by themselves.',
    whyDist: 'Closest {d}, guaranteed {g}',
    why3: 'Every flight in the show has {p} pairs. Each one is checked by solving its equation, not by sampling.',
    whyRef: 'The idea: CAPT (Turpin, Michael, Kumar, IJRR 2014)',
    chaos: 'Fly it without a plan', chaosNote: 'Destinations are handed out at random. Drones that touch fall, and hit others on the way down.',
    fix: 'Fly it properly again',
    realTitle: 'Fly it with real drones',
    real1: 'Each flight you see is a 7th-order polynomial, the same form a Crazyflie evaluates on board. So it exports as is, with nothing approximated.',
    drones: 'Drones', spacing: 'Minimum gap', vmax: 'Top speed', words: 'Words', unitD: '{n}', unitM: '{n} m', unitV: '{n} m/s',
    arena: 'Space needed', time: 'Flight time', near: 'Closest moment', memory: 'Trajectory memory', memoryVal: '{a} of 31 pieces',
    tooFew: 'That is too few drones to read this many letters. Try {n} or more.', overflow: 'The path is longer than the drone’s memory. Try a different fleet size.',
    preview: 'Preview in the sky', download: 'Get Crazyswarm2 files', downloadBig: 'Get the full {n}-drone show as CSV (Skybrush)', packing: 'Packing {n}%', saved: 'File saved',
    warn: 'This plan has been checked in software but not yet flown. Rehearse in simulation, then use a net and an emergency stop. In most countries outdoor swarms need approval from the aviation authority.',
    noGl: 'This browser cannot draw the sky. Please open it in a recent Chrome, Safari, Edge or Firefox.',
    failed: 'The flight could not be planned. Please try again.', blank: 'Type something the drones can write.',
  },
};

export let lang = 'en';
// Values every string may use, such as the size of the fleet.
const shared = {};
export const t = (key, vars) => (T[lang][key] ?? T.en[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => { const v = vars?.[k] ?? shared[k] ?? ''; return typeof v === 'number' && k !== 'y' ? v.toLocaleString(lang) : v; });
export const keys = (l) => Object.keys(T[l]);

/** Drones match the year being waited for, so the copy changes with it. */
export function setFleet(n) { Object.assign(shared, { n, y: n, p: (n * (n - 1)) / 2 }); refresh(); }

export function setLang(next) { lang = LANGS.includes(next) ? next : 'en'; refresh(); }

function refresh() {
  document.documentElement.lang = lang;
  document.title = t('title');
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  for (const el of document.querySelectorAll('[data-t-placeholder]')) el.placeholder = t(el.dataset.tPlaceholder);
  for (const el of document.querySelectorAll('[data-t-label]')) el.setAttribute('aria-label', t(el.dataset.tLabel));
}
