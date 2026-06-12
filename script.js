'use strict';

/* ══════════════════════════════════════════════════════════════
   KONSTANTE
══════════════════════════════════════════════════════════════ */
const EMOJIS = [
    '🍵', '🩰', '🎀', '🌷', '🥑',
    '🧁', '🍈', '🍃', '🧴', '🧸',
    '🍪', '🥐', '🧺', '👒', '🌸'
];

const DIFFICULTY = {
    easy:   { pairs: 3,  label: 'Lako',    timeLimit: 60  },
    medium: { pairs: 8,  label: 'Srednje',  timeLimit: 120 },
    hard:   { pairs: 15, label: 'Teško',    timeLimit: 240 }
};

const MODE_HINT = {
    classic: 'Igraj bez vremenskog pritiska. Broji se broj poteza.',
    timed:   'Pronađi sve parove pre nego što vreme istekne!'
};

/* ══════════════════════════════════════════════════════════════
   GLOBALNO STANJE
══════════════════════════════════════════════════════════════ */
let selectedDifficulty = 'easy';
let selectedMode       = 'classic';
let game               = null;
let paused             = false;
let lbTab              = 'classic'; // aktivni tab u tabeli rezultata
let lbFrom             = 'start';   // odakle je tabela otvorena
let bgMusic;                        // audio element (inicijalizuje se u ready())

/* ══════════════════════════════════════════════════════════════
   DOM READY — event listeneri
══════════════════════════════════════════════════════════════ */
$(function () {

    bgMusic = document.getElementById('bg-music');

    /* ── Izbor težine ──────────────────────────────────────── */
    $('#difficulty-group').on('click', '[data-difficulty]', function () {
        $(this).addClass('active').siblings().removeClass('active');
        selectedDifficulty = $(this).data('difficulty');
    });

    /* ── Izbor režima ──────────────────────────────────────── */
    $('#mode-group').on('click', '[data-mode]', function () {
        $(this).addClass('active').siblings().removeClass('active');
        selectedMode = $(this).data('mode');
        $('#mode-hint').text(MODE_HINT[selectedMode]);
    });

    /* ── Navigacija ────────────────────────────────────────── */
    $('#start-btn').on('click', startGame);
    $('#back-btn').on('click', goToStart);

    $('#lb-open-btn').on('click', function () { openLeaderboard('start'); });
    $('#view-lb-btn').on('click', function () { openLeaderboard('end'); });

    $('#lb-back-btn').on('click', function () {
        showScreen(lbFrom === 'end' ? '#end-screen' : '#start-screen');
    });

    /* ── Tabovi tabele rezultata ────────────────────────────── */
    $(document).on('click', '.tab-btn', function () {
        renderLB($(this).data('tab'));
    });

    /* ── Pauza i zvuk ──────────────────────────────────────── */
    $('#pause-btn').on('click', togglePause);
    $('#resume-btn').on('click', resumeGame);
    $('#mute-btn').on('click', toggleMute);
    $('#home-btn').on('click', function () {
        if (confirm('Napustiti trenutnu partiju i vratiti se na početak?')) goToStart();
    });

    /* ── Čuvanje i brisanje rezultata ──────────────────────── */
    $('#save-score-btn').on('click', saveScore);
    $('#player-name').on('keydown', function (e) {
        if (e.key === 'Enter') saveScore();
    });
    $('#clear-lb-btn').on('click', clearLeaderboard);

});

/* ══════════════════════════════════════════════════════════════
   POMOĆNE FUNKCIJE
══════════════════════════════════════════════════════════════ */

/* Prikazuje ekran sa datim CSS selektorom, sakriva ostale */
function showScreen(selector) {
    $('.screen').removeClass('active');
    $(selector).addClass('active');
}

/* Fisher-Yates shuffle */
function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

/* Formatuje sekunde u M:SS */
function formatTime(secs) {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
}

/* jQuery idiom za escapeHtml — sprečava XSS u tabeli */
function escapeHtml(str) {
    return $('<div>').text(str).html();
}

/* ══════════════════════════════════════════════════════════════
   MUZIKA
══════════════════════════════════════════════════════════════ */
function playMusic()  { if (bgMusic) bgMusic.play().catch(() => {}); }
function pauseMusic() { if (bgMusic) bgMusic.pause(); }

function toggleMute() {
    bgMusic.muted = !bgMusic.muted;
    $('#mute-btn').text(bgMusic.muted ? '🔇' : '🔊');
}

/* ══════════════════════════════════════════════════════════════
   PAUZA
══════════════════════════════════════════════════════════════ */
function togglePause() {
    paused ? resumeGame() : pauseGame();
}

function pauseGame() {
    if (!game || game.locked) return;

    paused      = true;
    game.locked = true;
    stopTick();
    pauseMusic();

    /* Vrati sve okrenute (ne pogođene) kartice licem nadole */
    $.each(game.flipped, function (_, $card) {
        $card.removeClass('flipped');
    });
    game.flipped = [];

    $('#pause-overlay').removeClass('hidden');
    $('#pause-btn').text('▶');
}

function resumeGame() {
    if (!game) return;
    paused      = false;
    game.locked = false;
    $('#pause-overlay').addClass('hidden');
    $('#pause-btn').text('⏸');
    playMusic();
    startTick();
}

/* ══════════════════════════════════════════════════════════════
   POKRETANJE IGRE
══════════════════════════════════════════════════════════════ */
function startGame() {
    const cfg = DIFFICULTY[selectedDifficulty];

    game = {
        difficulty:   selectedDifficulty,
        mode:         selectedMode,
        totalPairs:   cfg.pairs,
        matched:      0,
        moves:        0,
        elapsed:      0,
        timeLeft:     cfg.timeLimit,
        tick:         null,
        flipped:      [],   /* čuva jQuery objekte okrenute kartice */
        locked:       false,
        finalElapsed: 0,
        finalWon:     false
    };

    paused = false;
    $('#pause-overlay').addClass('hidden');
    $('#pause-btn').text('⏸');
    $('#mute-btn').text(bgMusic.muted ? '🔇' : '🔊');

    $('#hud-level').text(cfg.label);
    $('#hud-moves').text('0');
    $('#hud-timer')
        .text(selectedMode === 'timed' ? formatTime(cfg.timeLimit) : '0:00')
        .removeClass('danger');

    const $grid = $('#card-grid');
    $grid.attr('class', `card-grid grid-${selectedDifficulty}`).empty();

    const pool = shuffle([
        ...EMOJIS.slice(0, cfg.pairs),
        ...EMOJIS.slice(0, cfg.pairs)
    ]);
    $.each(pool, function (_, emoji) {
        $grid.append(makeCard(emoji));
    });

    showScreen('#game-screen');
    playMusic();
    startTick();
}

/* ══════════════════════════════════════════════════════════════
   KREIRANJE KARTICE
══════════════════════════════════════════════════════════════ */
function makeCard(emoji) {
    return $('<div>')
        .addClass('card')
        .attr('data-emoji', emoji)
        .html(`
            <div class="card-inner">
                <div class="card-face card-back"></div>
                <div class="card-face card-front">${emoji}</div>
            </div>`)
        .on('click', function () { onCardClick($(this)); });
}

/* ══════════════════════════════════════════════════════════════
   LOGIKA OKRETANJA KARTICA
══════════════════════════════════════════════════════════════ */
function onCardClick($card) {
    if (paused || game.locked) return;
    if ($card.hasClass('flipped') || $card.hasClass('matched')) return;
    if (game.flipped.length >= 2) return;

    $card.addClass('flipped');
    game.flipped.push($card);

    if (game.flipped.length === 2) {
        game.moves++;
        $('#hud-moves').text(game.moves);
        checkPair();
    }
}

function checkPair() {
    const [$a, $b] = game.flipped;

    if ($a.attr('data-emoji') === $b.attr('data-emoji')) {
        /* Pogodak */
        $a.addClass('matched');
        $b.addClass('matched');
        game.matched++;
        game.flipped = [];

        if (game.matched === game.totalPairs) {
            setTimeout(() => finishGame(true), 500);
        }
    } else {
        /* Nije pogodak — blokiraj i vrati posle 1s */
        game.locked = true;
        setTimeout(function () {
            $a.removeClass('flipped');
            $b.removeClass('flipped');
            if (game) {
                game.flipped = [];
                game.locked  = false;
            }
        }, 1000);
    }
}

/* ══════════════════════════════════════════════════════════════
   TAJMER
══════════════════════════════════════════════════════════════ */
function startTick() {
    clearInterval(game.tick);

    if (game.mode === 'classic') {
        game.tick = setInterval(function () {
            game.elapsed++;
            $('#hud-timer').text(formatTime(game.elapsed));
        }, 1000);
    } else {
        game.tick = setInterval(function () {
            game.timeLeft--;
            $('#hud-timer').text(formatTime(game.timeLeft));
            if (game.timeLeft <= 10) $('#hud-timer').addClass('danger');
            if (game.timeLeft <= 0) finishGame(false);
        }, 1000);
    }
}

function stopTick() {
    clearInterval(game.tick);
    game.tick = null;
}

/* ══════════════════════════════════════════════════════════════
   KRAJ IGRE
══════════════════════════════════════════════════════════════ */
function finishGame(won) {
    stopTick();
    game.locked = true;
    paused      = false;
    $('#pause-overlay').addClass('hidden');

    const cfg     = DIFFICULTY[game.difficulty];
    const elapsed = game.mode === 'classic'
        ? game.elapsed
        : cfg.timeLimit - game.timeLeft;

    game.finalElapsed = elapsed;
    game.finalWon     = won;

    $('#end-moves').text(game.moves);
    $('#end-time').text(formatTime(elapsed));

    if (won) {
        $('#end-emoji').text('🎀');
        $('#end-title').text('Bravo!');
        $('#end-sub').text('Pronašla si sve parove!');
    } else {
        $('#end-emoji').text('🍃');
        $('#end-title').text('Vreme je isteklo');
        $('#end-sub').text('Pokušaj ponovo — možeš bolje!');
    }

    /* Resetuj formu za ime */
    $('#player-name').val('');
    $('#save-score-btn').prop('disabled', false);
    $('#save-confirm').addClass('hidden');

    setTimeout(function () {
        showScreen('#end-screen');
    }, won ? 420 : 100);
}

/* ══════════════════════════════════════════════════════════════
   ČUVANJE REZULTATA
══════════════════════════════════════════════════════════════ */
function saveScore() {
    const name = $('#player-name').val().trim();

    if (!name) {
        /* Shake animacija ako je polje prazno */
        $('#player-name')
            .addClass('shake')
            .one('animationend', function () { $(this).removeClass('shake'); });
        return;
    }

    const cfg = DIFFICULTY[game.difficulty];
    addEntry(game.mode, {
        name,
        difficulty:      game.difficulty,
        difficultyLabel: cfg.label,
        moves:           game.moves,
        time:            game.finalElapsed,
        won:             game.finalWon,
        matched:         game.matched,
        totalPairs:      game.totalPairs
    });

    $('#save-score-btn').prop('disabled', true);
    $('#save-confirm').removeClass('hidden');

    setTimeout(function () { openLeaderboard('end'); }, 1100);
}

/* ══════════════════════════════════════════════════════════════
   TABELA REZULTATA — localStorage
══════════════════════════════════════════════════════════════ */
function getLB() {
    try {
        return JSON.parse(localStorage.getItem('memory_lb') || '{"classic":[],"timed":[]}');
    } catch (_) {
        return { classic: [], timed: [] };
    }
}

function saveLBData(data) {
    localStorage.setItem('memory_lb', JSON.stringify(data));
}

function addEntry(mode, entry) {
    const lb = getLB();
    if (!lb[mode]) lb[mode] = [];
    lb[mode].push(entry);

    lb[mode].sort(function (a, b) {
        if (mode === 'timed' && a.won !== b.won) return b.won - a.won;
        if (a.moves !== b.moves) return a.moves - b.moves;
        return a.time - b.time;
    });

    lb[mode] = lb[mode].slice(0, 15);
    saveLBData(lb);
}

/* ── Otvaranje ekrana tabele ────────────────────────────────── */
function openLeaderboard(from) {
    lbFrom = from || 'start';
    renderLB(lbTab);
    showScreen('#leaderboard-screen');
}

/* ── Renderovanje tabele ────────────────────────────────────── */
function renderLB(tab) {
    lbTab = tab;

    /* Aktivni tab */
    $('.tab-btn').each(function () {
        $(this).toggleClass('active', $(this).data('tab') === tab);
    });

    const lb      = getLB();
    const entries = lb[tab] || [];
    const isTimed = (tab === 'timed');

    /* Zaglavlje tabele */
    $('#lb-thead').html(`<tr>
        <th>#</th>
        <th>Ime</th>
        <th>Nivo</th>
        <th>Potezi</th>
        <th>Vreme</th>
        ${isTimed ? '<th>Status</th>' : ''}
    </tr>`);

    if (entries.length === 0) {
        $('#lb-tbody').empty();
        $('#lb-empty').removeClass('hidden');
        return;
    }

    $('#lb-empty').addClass('hidden');

    const rows = $.map(entries, function (e, i) {
        const statusCell = isTimed
            ? `<td class="status-${e.won ? 'won' : 'lost'}">${e.won ? '✓' : '✗'}</td>`
            : '';
        return `<tr>
            <td class="lb-rank">${i + 1}</td>
            <td class="lb-name">${escapeHtml(e.name)}</td>
            <td>${escapeHtml(e.difficultyLabel)}</td>
            <td>${e.moves}</td>
            <td>${formatTime(e.time)}</td>
            ${statusCell}
        </tr>`;
    });

    $('#lb-tbody').html(rows.join(''));
}

/* ── Brisanje tabele ────────────────────────────────────────── */
function clearLeaderboard() {
    if (!confirm('Obrisati sve rezultate iz tabele? Ova akcija se ne može poništiti.')) return;
    saveLBData({ classic: [], timed: [] });
    renderLB(lbTab);
}

/* ══════════════════════════════════════════════════════════════
   POVRATAK NA POČETAK
══════════════════════════════════════════════════════════════ */
function goToStart() {
    if (game) stopTick();
    game   = null;
    paused = false;
    $('#pause-overlay').addClass('hidden');
    pauseMusic();
    showScreen('#start-screen');
}
