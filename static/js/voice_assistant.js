/**
 * RELATE (LUXSTORE) - AI VOICE ASSISTANT
 * Features:
 * - Continuous "Hey Relate" Wake-Word Detection
 * - Real-Time Speech Recognition & Live Transcription
 * - Conversational AI Product Suggestions for Occasions & Events
 * - Voice Actions (Add to Cart, View Cart, Checkout, Category Filters)
 * - Custom Voice Options (Voice Selector, Pitch, Speed, Test Preview)
 * - Synthesized Audio Chimes (Web Audio API)
 * - Fallback & Error Handling (Never leaves user hanging)
 */

(function () {
    'use strict';

    // -------------------------------------------------------------------------
    // ASSISTANT STATE & CONFIGURATION
    // -------------------------------------------------------------------------
    const state = {
        assistantState: 'idle', // 'idle' | 'listening' | 'processing' | 'speaking' | 'error'
        isOpen: false,
        isListening: false,
        isWakeWordActive: false,
        isSpeaking: false,
        isProcessing: false,
        isMuted: false,
        activeUtterance: null,
        lastRecommendedProduct: null,
        lastReplyText: '',
        aiStatusLabel: 'Ready to assist',
        sessionId: 'va_' + Math.random().toString(36).slice(2, 10) + '_' + Date.now(),
        voices: [],
        settings: {
            voiceURI: '',
            voiceName: '',
            lang: 'en-IN',
            rate: 1.0,
            pitch: 1.0,
            wakeWordEnabled: true,
            muted: false
        },
        recognition: null,
        speechSupported: false,
        synthesisSupported: false,
        silenceTimer: null,
        speechFailsafeTimeout: null,
        interimQueryTimeout: null,
        lastSpokenText: '',
        lastSubmittedQuery: '',
        lastSubmittedAt: 0,
        restartRecognitionTimeout: null
    };

    // Load saved settings from localStorage
    try {
        const saved = localStorage.getItem('relate_voice_settings');
        if (saved) {
            state.settings = Object.assign(state.settings, JSON.parse(saved));
            state.isMuted = Boolean(state.settings.muted);
        }
    } catch (e) {
        console.warn('Could not load voice settings from localStorage:', e);
    }

    function setAssistantState(nextState, customStatus = null) {
        state.assistantState = nextState;
        if (customStatus) {
            updateStatus(customStatus);
            return;
        }
        const map = {
            idle: state.aiStatusLabel || 'Ready to assist',
            listening: 'Listening...',
            processing: 'Understanding your request...',
            speaking: 'Speaking...',
            error: 'Voice input unavailable — type below'
        };
        updateStatus(map[nextState] || 'Ready to assist');
    }

    // -------------------------------------------------------------------------
    // WEB AUDIO API CHIME GENERATOR
    // -------------------------------------------------------------------------
    function playChime(type = 'wake') {
        try {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            if (!AudioContext) return;
            const ctx = new AudioContext();
            const now = ctx.currentTime;

            if (type === 'wake') {
                // Two-tone rising chime (D5 -> A5)
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(587.33, now); // D5
                osc.frequency.exponentialRampToValueAtTime(880.0, now + 0.14); // A5
                gain.gain.setValueAtTime(0.09, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now);
                osc.stop(now + 0.28);
            } else if (type === 'success') {
                // Bright confirmation bell (F#5 -> C#6)
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(739.99, now);
                osc.frequency.exponentialRampToValueAtTime(1108.73, now + 0.12);
                gain.gain.setValueAtTime(0.08, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now);
                osc.stop(now + 0.3);
            }
        } catch (e) {
            // Audio context may require prior user interaction in strict browsers
        }
    }

    // -------------------------------------------------------------------------
    // SPEECH SYNTHESIS ENGINE (CUSTOMIZABLE VOICES)
    // -------------------------------------------------------------------------
    function initSpeechSynthesis() {
        if (!('speechSynthesis' in window)) {
            state.synthesisSupported = false;
            return;
        }
        state.synthesisSupported = true;

        function loadVoices() {
            state.voices = window.speechSynthesis.getVoices() || [];
            populateVoiceDropdown();
        }

        loadVoices();
        if (window.speechSynthesis.onvoiceschanged !== undefined) {
            window.speechSynthesis.onvoiceschanged = loadVoices;
        }
    }

    function populateVoiceDropdown() {
        const select = document.getElementById('va-voice-select');
        if (!select || !state.voices.length) return;

        const currentVal = state.settings.voiceURI || select.value;
        select.innerHTML = '<option value="">Default System Voice</option>';

        // Filter / sort for clean English & native natural voices
        const sorted = [...state.voices].sort((a, b) => {
            const aEn = a.lang.toLowerCase().startsWith('en');
            const bEn = b.lang.toLowerCase().startsWith('en');
            if (aEn && !bEn) return -1;
            if (!aEn && bEn) return 1;
            return a.name.localeCompare(b.name);
        });

        sorted.forEach(voice => {
            const opt = document.createElement('option');
            opt.value = voice.voiceURI;
            const langLabel = voice.lang ? ` (${voice.lang})` : '';
            opt.textContent = `${voice.name}${langLabel}`;
            if (voice.voiceURI === currentVal || voice.name === state.settings.voiceName) {
                opt.selected = true;
            }
            select.appendChild(opt);
        });
    }

    function getSelectedVoice() {
        if (!state.voices.length) return null;
        if (state.settings.voiceURI) {
            const match = state.voices.find(v => v.voiceURI === state.settings.voiceURI);
            if (match) return match;
        }
        if (state.settings.voiceName) {
            const match = state.voices.find(v => v.name === state.settings.voiceName);
            if (match) return match;
        }
        // Prefer Indian English (en-IN) natural voices first, then other English voices
        const preferredIn = state.voices.find(v =>
            v.lang.toLowerCase().includes('en-in') &&
            (v.name.includes('Google') || v.name.includes('Natural') || v.name.includes('Neerja') || v.name.includes('Prabhat') || v.name.includes('Heera') || v.name.includes('Ravi'))
        ) || state.voices.find(v => v.lang.toLowerCase().includes('en-in'));
        if (preferredIn) return preferredIn;

        const preferred = state.voices.find(v =>
            v.lang.toLowerCase().startsWith('en') &&
            (v.name.includes('Google') || v.name.includes('Natural') || v.name.includes('Samantha') || v.name.includes('Zira') || v.name.includes('Jenny') || v.name.includes('Guy'))
        );
        if (preferred) return preferred;

        // Default to any English voice
        return state.voices.find(v => v.lang.toLowerCase().startsWith('en')) || state.voices[0];
    }

    function formatTextForSpeech(rawText) {
        if (!rawText) return '';
        return String(rawText)
            .replace(/₹\s?([\d,]+)/g, '$1 rupees')
            .replace(/\bRs\.?\s*([\d,]+)/gi, '$1 rupees')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function speak(text, onComplete) {
        state.lastReplyText = text || state.lastReplyText;
        if (!state.synthesisSupported || !text || state.isMuted) {
            if (onComplete) onComplete();
            return;
        }

        // Cancel any ongoing speech so responses never overlap
        stopSpeaking();

        const speechReadyText = formatTextForSpeech(text);
        const utterance = new SpeechSynthesisUtterance(speechReadyText);
        const voice = getSelectedVoice();
        if (voice) {
            utterance.voice = voice;
            utterance.lang = voice.lang;
        } else {
            utterance.lang = 'en-IN';
        }

        utterance.rate = state.settings.rate || 1.0;
        utterance.pitch = state.settings.pitch || 1.0;
        utterance.volume = 1.0;

        // Keep global reference to prevent Chrome garbage-collection bug
        window.__relateSpeechUtterance = utterance;
        state.isSpeaking = true;
        state.activeUtterance = utterance;
        updateSpeakingVisuals(true);
        pauseRecognitionForSpeech();

        let finalized = false;
        const finalizeSpeech = () => {
            if (finalized) return;
            finalized = true;
            clearTimeout(state.speechFailsafeTimeout);
            state.isSpeaking = false;
            state.activeUtterance = null;
            window.__relateSpeechUtterance = null;
            updateSpeakingVisuals(false);
            resumeRecognitionAfterSpeech();
            if (onComplete) onComplete();
        };

        // Failsafe watchdog: Chrome on Windows frequently drops `onend` on speech synthesis!
        const estimatedDurationMs = Math.max(2200, (speechReadyText.length * 85) + 1200);
        clearTimeout(state.speechFailsafeTimeout);
        state.speechFailsafeTimeout = setTimeout(() => {
            if (state.activeUtterance === utterance) {
                finalizeSpeech();
            }
        }, estimatedDurationMs);

        utterance.onend = finalizeSpeech;
        utterance.onerror = (e) => {
            console.warn('Speech synthesis notice:', e);
            finalizeSpeech();
        };

        try {
            window.speechSynthesis.speak(utterance);
        } catch (err) {
            console.warn('Speech synthesis speak error:', err);
            finalizeSpeech();
        }
    }

    function stopSpeaking() {
        clearTimeout(state.speechFailsafeTimeout);
        if ('speechSynthesis' in window && window.speechSynthesis.speaking) {
            window.speechSynthesis.cancel();
        }
        state.isSpeaking = false;
        state.activeUtterance = null;
        window.__relateSpeechUtterance = null;
        updateSpeakingVisuals(false);
        resumeRecognitionAfterSpeech();
    }

    function updateSpeakingVisuals(isSpeaking) {
        const stopBtn = document.getElementById('va-stop-speech-btn');
        const fab = document.getElementById('voice-assistant-fab');
        const pulse = document.getElementById('va-header-pulse');

        if (stopBtn) stopBtn.classList.toggle('hidden', !isSpeaking);
        if (fab) fab.classList.toggle('is-speaking', isSpeaking);
        if (pulse) pulse.classList.toggle('speaking', isSpeaking);
    }

    // -------------------------------------------------------------------------
    // SPEECH RECOGNITION ENGINE (WAKE-WORD & COMMANDS)
    // -------------------------------------------------------------------------
    function initSpeechRecognition() {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            state.speechSupported = false;
            updateStatus('Mic not supported in this browser • Type below');
            const micBtn = document.getElementById('va-mic-btn');
            if (micBtn) micBtn.title = 'Speech recognition not supported in this browser';
            return;
        }

        state.speechSupported = true;
        const recog = new SpeechRecognition();
        recog.continuous = true;
        recog.interimResults = true;
        recog.lang = 'en-IN';
        recog.maxAlternatives = 1;

        recog.onstart = () => {
            state.isWakeWordActive = true;
            updateWakeWordStatus();
        };

        recog.onresult = (event) => {
            let interimTranscript = '';
            let finalTranscript = '';

            for (let i = event.resultIndex; i < event.results.length; ++i) {
                const transcript = event.results[i][0].transcript;
                if (event.results[i].isFinal) {
                    finalTranscript += transcript;
                } else {
                    interimTranscript += transcript;
                }
            }

            const currentSpoken = (finalTranscript || interimTranscript).trim();
            if (!currentSpoken) return;

            // Check for Wake-Word: require greeting prefix ("Hey/Hi/Hello/Ok Relate", including common en-IN STT variants)
            // so casual words like "reality" or "relate" in conversation with a friend do not falsely trigger
            const wakeMatch = currentSpoken.match(/\b(?:hey|hay|he|hi|hello|ok|okay|a)[,\s]+(?:relate|re[\s-]*late|reality|relay|relat|relet|elate|delete)\b|\bheyrelate\b/i);

            // Only show live transcription when actively listening or wake word was spoken
            if (state.isListening || wakeMatch) {
                showLiveTranscription(currentSpoken);
            }

            if (wakeMatch) {
                // Wake word detected!
                playChime('wake');
                if (!state.isOpen) {
                    openAssistantPanel();
                }

                // Check if user continued their command in the same utterance
                // e.g., "Hey Relate, add iPhone 13 Pro to cart"
                const wakeIndex = wakeMatch.index + wakeMatch[0].length;
                const commandAfterWake = currentSpoken.slice(wakeIndex).trim().replace(/^[,.!\s]+/, '');

                if (commandAfterWake.length > 2) {
                    clearTimeout(state.silenceTimer);
                    clearTimeout(state.interimQueryTimeout);
                    handleQuery(commandAfterWake);
                    return;
                }

                // If user just said "Hey Relate", acknowledge with voice and listen for one command
                if (!commandAfterWake && !state.isListening) {
                    state.isListening = true;
                    updateListeningVisuals(true);
                    setAssistantState('listening', 'Listening... speak your request');
                    speak("Hello! I'm listening. What would you like to explore?", () => {
                        resetSilenceTimer();
                    });
                    return;
                }
            }

            // Only process speech without wake word when actively listening (mic tapped or post-"Hey Relate" window)
            if (state.isListening) {
                let queryCandidate = (finalTranscript || interimTranscript).trim();
                const prefixMatch = queryCandidate.match(/^(?:\b(?:hey|hay|he|hi|hello|ok|okay|a)[,\s]+(?:relate|re[\s-]*late|reality|relay|relat|relet|elate|delete)\b|\bheyrelate\b)[,.!\s]*/i);
                if (prefixMatch) {
                    queryCandidate = queryCandidate.slice(prefixMatch[0].length).trim();
                }

                if (queryCandidate.length > 1) {
                    if (finalTranscript) {
                        clearTimeout(state.silenceTimer);
                        clearTimeout(state.interimQueryTimeout);
                        handleQuery(queryCandidate);
                    } else {
                        // Interim text with natural speech pause detection (1000ms pause)
                        clearTimeout(state.interimQueryTimeout);
                        state.interimQueryTimeout = setTimeout(() => {
                            if (!state.isSpeaking && queryCandidate.length > 1) {
                                clearTimeout(state.silenceTimer);
                                handleQuery(queryCandidate);
                            }
                        }, 1000);
                    }
                }
            }
        };

        recog.onerror = (event) => {
            if (event.error === 'no-speech') {
                return;
            }
            if (event.error === 'not-allowed') {
                console.warn('Microphone permission requires user click or permission in browser settings.');
                state.isWakeWordActive = false;
                state.isListening = false;
                updateListeningVisuals(false);
                updateWakeWordStatus();
                updateStatus('Microphone click required • Tap mic to activate');
                return;
            }
            console.warn('Speech recognition notice:', event.error);
            state.isWakeWordActive = false;
            if ((state.settings.wakeWordEnabled || state.isListening) && !state.isSpeaking) {
                scheduleRestartRecognition(500);
            }
        };

        recog.onend = () => {
            state.isWakeWordActive = false;
            // Automatically restart if wake word or active mic listening is on and assistant is not speaking
            if ((state.settings.wakeWordEnabled || state.isListening) && !state.isSpeaking) {
                scheduleRestartRecognition(350);
            } else {
                updateWakeWordStatus();
            }
        };

        state.recognition = recog;

        // Auto-start wake-word listening if enabled in settings
        if (state.settings.wakeWordEnabled) {
            startRecognition();
        }
    }

    function startRecognition() {
        if (!state.recognition || state.isWakeWordActive) return;
        try {
            state.recognition.start();
        } catch (e) {
            // If recognition is still tearing down from stop(), retry once cleanly
            if ((state.settings.wakeWordEnabled || state.isListening) && !state.isSpeaking) {
                scheduleRestartRecognition(500);
            }
        }
    }

    function stopRecognition() {
        clearTimeout(state.restartRecognitionTimeout);
        if (state.recognition && state.isWakeWordActive) {
            try {
                state.recognition.stop();
            } catch (e) {}
        }
        state.isWakeWordActive = false;
        state.isListening = false;
        updateListeningVisuals(false);
        updateWakeWordStatus();
    }

    function pauseRecognitionForSpeech() {
        if (state.recognition && state.isWakeWordActive) {
            try {
                state.recognition.stop();
            } catch (e) {}
        }
    }

    function resumeRecognitionAfterSpeech() {
        if (state.settings.wakeWordEnabled) {
            scheduleRestartRecognition(350);
        }
    }

    function scheduleRestartRecognition(delay = 350) {
        clearTimeout(state.restartRecognitionTimeout);
        state.restartRecognitionTimeout = setTimeout(() => {
            if ((state.settings.wakeWordEnabled || state.isListening) && !state.isSpeaking && !state.isWakeWordActive) {
                startRecognition();
            }
        }, delay);
    }

    function resetSilenceTimer() {
        clearTimeout(state.silenceTimer);
        state.silenceTimer = setTimeout(() => {
            if (state.isListening && !state.isSpeaking) {
                state.isListening = false;
                updateListeningVisuals(false);
                hideLiveTranscription();
                setAssistantState('idle');
            }
        }, 10000);
    }

    // -------------------------------------------------------------------------
    // QUERY EXECUTION & RESPONSE HANDLER
    // -------------------------------------------------------------------------
    async function handleQuery(queryText) {
        const cleanQuery = (queryText || '').trim();
        if (!cleanQuery) return;

        // Prevent duplicate rapid-fire submissions from interim/final STT events
        const now = Date.now();
        if (state.isProcessing) return;
        if (cleanQuery.toLowerCase() === state.lastSubmittedQuery && (now - state.lastSubmittedAt) < 1800) {
            return;
        }
        state.lastSubmittedQuery = cleanQuery.toLowerCase();
        state.lastSubmittedAt = now;
        state.isProcessing = true;

        state.isListening = false;
        updateListeningVisuals(false);
        hideLiveTranscription();
        clearTimeout(state.silenceTimer);

        // Add User Speech Bubble in Chat Body
        appendMessage('user', cleanQuery);
        setAssistantState('processing', 'Understanding your request...');

        // Gather context from window.RelateApp
        let currentProduct = null;
        if (window.RelateApp && typeof window.RelateApp.getCurrentProduct === 'function') {
            currentProduct = window.RelateApp.getCurrentProduct();
        }
        let customerId = null;
        if (window.RelateApp && typeof window.RelateApp.getCurrentUser === 'function') {
            const user = window.RelateApp.getCurrentUser();
            if (user && user.customer_id) customerId = user.customer_id;
        }
        let currentCart = [];
        if (window.RelateApp && typeof window.RelateApp.getCart === 'function') {
            currentCart = window.RelateApp.getCart();
        }

        const effectiveSessionId = customerId ? `user_${customerId}` : state.sessionId;

        try {
            setAssistantState('processing', 'Finding matching products...');
            const response = await fetch('/api/assistant/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    query: cleanQuery,
                    current_product: currentProduct,
                    last_recommended_product: state.lastRecommendedProduct,
                    customer_id: customerId,
                    session_id: effectiveSessionId,
                    cart: currentCart
                })
            });

            if (!response.ok) {
                throw new Error(`Server returned HTTP ${response.status}`);
            }

            const data = await response.json();
            handleAssistantReply(data);
        } catch (error) {
            console.error('Error fetching voice assistant reply:', error);
            const fallbackText = "I'm having trouble connecting to the server right now. Please try again.";
            appendMessage('assistant', fallbackText);
            speak(fallbackText);
            setAssistantState('error', 'Backend unavailable • Try again');
        } finally {
            state.isProcessing = false;
        }
    }

    function handleAssistantReply(data) {
        const replyText = data.reply || "I've checked the catalog for you.";
        const products = data.products || [];
        const companionProducts = data.companion_products || [];
        const comparison = data.comparison || null;
        const action = data.action || { type: 'none' };

        if (data.status_label) {
            state.aiStatusLabel = data.status_label;
        }

        // Save last recommended product for context follow-ups
        if (products && products.length > 0) {
            state.lastRecommendedProduct = products[0];
        }

        // 1. Execute direct UI / Cart / Order actions
        if (action.type === 'add_to_cart' && action.product_id) {
            if (window.RelateApp && typeof window.RelateApp.addToCart === 'function') {
                window.RelateApp.addToCart(action.product_id);
                playChime('success');
            }
            if (products && products.length > 0) {
                state.lastRecommendedProduct = products[0];
            }
        } else if (action.type === 'remove_from_cart' && action.product_id) {
            if (window.RelateApp && typeof window.RelateApp.removeFromCart === 'function') {
                window.RelateApp.removeFromCart(action.product_id);
            }
        } else if (action.type === 'view_product' && action.product_id) {
            if (window.RelateApp && typeof window.RelateApp.renderProductDetail === 'function') {
                window.RelateApp.renderProductDetail(action.product_id);
            }
        } else if (action.type === 'view_cart') {
            if (window.RelateApp && typeof window.RelateApp.openCartDrawer === 'function') {
                window.RelateApp.openCartDrawer();
            }
        } else if (action.type === 'checkout' || action.type === 'order') {
            if (action.product_id && window.RelateApp && typeof window.RelateApp.addToCart === 'function') {
                window.RelateApp.addToCart(action.product_id);
                playChime('success');
            }
            if (action.show_cart && window.RelateApp && typeof window.RelateApp.openCartDrawer === 'function') {
                window.RelateApp.openCartDrawer();
                setTimeout(() => {
                    if (window.RelateApp && typeof window.RelateApp.openCheckoutPage === 'function') {
                        window.RelateApp.openCheckoutPage();
                    } else if (window.RelateApp && typeof window.RelateApp.navigateTo === 'function') {
                        window.RelateApp.navigateTo('checkout-section');
                    }
                }, 1200);
            } else if (window.RelateApp && typeof window.RelateApp.openCheckoutPage === 'function') {
                window.RelateApp.openCheckoutPage();
            } else if (window.RelateApp && typeof window.RelateApp.navigateTo === 'function') {
                window.RelateApp.navigateTo('checkout-section');
            }
        } else if (action.type === 'view_wishlist') {
            if (window.RelateApp && typeof window.RelateApp.openWishlist === 'function') {
                window.RelateApp.openWishlist();
            }
        } else if (action.type === 'navigate_category' && action.category) {
            if (window.RelateApp && typeof window.RelateApp.setCategory === 'function') {
                window.RelateApp.setCategory(action.category);
            }
            if (window.RelateApp && typeof window.RelateApp.navigateTo === 'function') {
                window.RelateApp.navigateTo('catalog-section');
            }
        }

        // 2. Render Assistant Bubble, Comparison Card & Interactive Product Cards
        appendMessage('assistant', replyText, products, action, companionProducts, comparison);

        // 3. Speak concise reply, then keep a 10s follow-up listening window if panel is open
        const startFollowUpWindow = () => {
            const isCheckout = action && (action.type === 'checkout' || action.type === 'order');
            if (state.isOpen && state.speechSupported && !isCheckout) {
                state.isListening = true;
                updateListeningVisuals(true);
                setAssistantState('listening', 'Listening for follow-up (10s)...');
                startRecognition();
                resetSilenceTimer();
            } else {
                setAssistantState('idle');
            }
        };

        if (!state.isMuted) {
            setAssistantState('speaking', 'Speaking...');
            speak(replyText, startFollowUpWindow);
        } else {
            startFollowUpWindow();
        }
    }

    // -------------------------------------------------------------------------
    // UI RENDERING & DOM BUILDERS
    // -------------------------------------------------------------------------
    function appendMessage(role, text, products = [], action = null, companion_products = [], comparison = null) {
        const container = document.getElementById('va-messages');
        if (!container) return;

        const msgDiv = document.createElement('div');
        msgDiv.className = `va-msg va-msg-${role}`;

        let actionBadgeHtml = '';
        if (action && action.type === 'add_to_cart') {
            actionBadgeHtml = `
                <div class="va-action-pill success">
                    <span><i class="fa-solid fa-circle-check"></i> Added to Cart</span>
                    <button class="va-inline-cart-btn" data-action="open-cart">
                        <i class="fa-solid fa-bag-shopping"></i> View Cart
                    </button>
                </div>
            `;
        } else if (action && (action.type === 'checkout' || action.type === 'order')) {
            actionBadgeHtml = `
                <div class="va-action-pill success">
                    <span><i class="fa-solid fa-bag-shopping"></i> Proceeding to Order / Checkout</span>
                    <button class="va-inline-cart-btn" data-action="open-checkout">
                        <i class="fa-solid fa-credit-card"></i> View Checkout
                    </button>
                </div>
            `;
        }

        let productsHtml = '';
        if (products && products.length > 0) {
            const cardsHtml = products.slice(0, 4).map(p => {
                const img = getProductThumbnail(p);
                const price = p.Price ? `₹${Number(p.Price).toLocaleString('en-IN')}` : '';
                return `
                    <div class="va-product-card" data-id="${p.ID}">
                        <div class="va-prod-img-box">
                            <img src="${img}" alt="${escapeHtml(p.Name)}" loading="lazy">
                        </div>
                        <div class="va-prod-info">
                            <h5 class="va-prod-title">${escapeHtml(p.Name)}</h5>
                            <div class="va-prod-meta">
                                <span class="va-prod-price">${price}</span>
                                <span class="va-prod-rating"><i class="fa-solid fa-star"></i> ${p.Rating || '4.5'}</span>
                            </div>
                            <div class="va-prod-actions">
                                <button class="va-btn-add-cart" data-id="${p.ID}">
                                    <i class="fa-solid fa-cart-plus"></i> Add
                                </button>
                                <button class="va-btn-view" data-id="${p.ID}">
                                    View
                                </button>
                            </div>
                        </div>
                    </div>
                `;
            }).join('');

            productsHtml = `<div class="va-products-carousel">${cardsHtml}</div>`;
        }

        let companionHtml = '';
        if (companion_products && companion_products.length > 0) {
            const compCards = companion_products.slice(0, 4).map(p => {
                const img = getProductThumbnail(p);
                const price = p.Price ? `₹${Number(p.Price).toLocaleString('en-IN')}` : '';
                const reason = p.recommendation_reason || 'Frequently bought together';
                return `
                    <div class="va-product-card va-companion-card" data-id="${p.ID}">
                        <div class="va-companion-reason" title="${escapeHtml(reason)}">
                            <i class="fa-solid fa-sparkles"></i> ${escapeHtml(reason)}
                        </div>
                        <div class="va-companion-main">
                            <div class="va-prod-img-box">
                                <img src="${img}" alt="${escapeHtml(p.Name)}" loading="lazy">
                            </div>
                            <div class="va-prod-info">
                                <h5 class="va-prod-title">${escapeHtml(p.Name)}</h5>
                                <div class="va-prod-meta">
                                    <span class="va-prod-price">${price}</span>
                                    <span class="va-prod-rating"><i class="fa-solid fa-star"></i> ${p.Rating || '4.5'}</span>
                                </div>
                                <div class="va-prod-actions">
                                    <button class="va-btn-add-cart" data-id="${p.ID}">
                                        <i class="fa-solid fa-cart-plus"></i> Add
                                    </button>
                                    <button class="va-btn-view" data-id="${p.ID}">
                                        View
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                `;
            }).join('');

            companionHtml = `
                <div class="va-companion-container">
                    <div class="va-companion-heading">
                        <i class="fa-solid fa-layer-group"></i> Usually Purchased Together
                    </div>
                    <div class="va-products-carousel">${compCards}</div>
                </div>
            `;
        }

        let comparisonHtml = '';
        if (comparison && comparison.items && comparison.items.length >= 2) {
            const [c1, c2] = comparison.items;
            comparisonHtml = `
                <div class="va-compare-card">
                    <strong><i class="fa-solid fa-scale-balanced"></i> Side-by-Side Comparison</strong>
                    <div class="va-compare-grid">
                        <div class="va-compare-col">
                            <h6 title="${escapeHtml(c1.Name)}">${escapeHtml(c1.Name)}</h6>
                            <p><strong>Price:</strong> ₹${Number(c1.Price || 0).toLocaleString('en-IN')}</p>
                            <p><strong>Rating:</strong> ★ ${c1.Rating || '4.5'}</p>
                            <p><strong>Category:</strong> ${escapeHtml(c1.Category || '')}</p>
                        </div>
                        <div class="va-compare-col">
                            <h6 title="${escapeHtml(c2.Name)}">${escapeHtml(c2.Name)}</h6>
                            <p><strong>Price:</strong> ₹${Number(c2.Price || 0).toLocaleString('en-IN')}</p>
                            <p><strong>Rating:</strong> ★ ${c2.Rating || '4.5'}</p>
                            <p><strong>Category:</strong> ${escapeHtml(c2.Category || '')}</p>
                        </div>
                    </div>
                </div>
            `;
        }

        msgDiv.innerHTML = `
            <div class="va-msg-bubble">
                ${actionBadgeHtml}
                <p>${escapeHtml(text)}</p>
                ${comparisonHtml}
                ${productsHtml}
                ${companionHtml}
            </div>
        `;

        container.appendChild(msgDiv);
        scrollChatToBottom();

        // Bind clicks on inline view-cart button
        msgDiv.querySelectorAll('[data-action="open-cart"]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (window.RelateApp && typeof window.RelateApp.openCartDrawer === 'function') {
                    window.RelateApp.openCartDrawer();
                }
            });
        });

        // Bind clicks on inline checkout button
        msgDiv.querySelectorAll('[data-action="open-checkout"]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (window.RelateApp && typeof window.RelateApp.openCheckoutPage === 'function') {
                    window.RelateApp.openCheckoutPage();
                } else if (window.RelateApp && typeof window.RelateApp.navigateTo === 'function') {
                    window.RelateApp.navigateTo('checkout-section');
                }
            });
        });

        // Bind clicks on mini product card buttons
        msgDiv.querySelectorAll('.va-btn-add-cart').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const pId = parseInt(btn.getAttribute('data-id'), 10);
                if (window.RelateApp && typeof window.RelateApp.addToCart === 'function') {
                    window.RelateApp.addToCart(pId);
                    playChime('success');
                    btn.innerHTML = '<i class="fa-solid fa-check"></i> Added';
                    btn.classList.add('added');
                }
            });
        });

        msgDiv.querySelectorAll('.va-btn-view').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const pId = parseInt(btn.getAttribute('data-id'), 10);
                let prodObj = [...(products || []), ...(companion_products || [])].find(p => parseInt(p.ID, 10) === pId);
                if (!prodObj && window.RelateApp && typeof window.RelateApp.getAllProducts === 'function') {
                    prodObj = window.RelateApp.getAllProducts().find(p => parseInt(p.ID, 10) === pId);
                }
                if (window.RelateApp && typeof window.RelateApp.renderProductDetail === 'function') {
                    window.RelateApp.renderProductDetail(prodObj || pId);
                }
            });
        });
    }

    function showLiveTranscription(text) {
        const bar = document.getElementById('va-live-stream');
        const span = document.getElementById('va-live-transcript');
        if (bar && span) {
            span.textContent = text;
            bar.classList.remove('hidden');
            scrollChatToBottom();
        }
    }

    function hideLiveTranscription() {
        const bar = document.getElementById('va-live-stream');
        if (bar) bar.classList.add('hidden');
    }

    function updateStatus(statusText) {
        const el = document.getElementById('va-status-text');
        if (el) el.textContent = statusText;
    }

    function updateListeningVisuals(isListening) {
        const micBtn = document.getElementById('va-mic-btn');
        const fab = document.getElementById('voice-assistant-fab');
        const pulse = document.getElementById('va-header-pulse');

        if (micBtn) micBtn.classList.toggle('active', isListening);
        if (fab) fab.classList.toggle('is-listening', isListening);
        if (pulse) pulse.classList.toggle('active', isListening);
    }

    function updateWakeWordStatus() {
        const toggleBtn = document.getElementById('va-wake-toggle-btn');
        const dot = document.getElementById('fab-status-dot');
        const isEnabled = state.settings.wakeWordEnabled;

        if (toggleBtn) {
            toggleBtn.classList.toggle('active', isEnabled);
            toggleBtn.querySelector('span').textContent = isEnabled ? 'Wake Word ON' : 'Wake Word OFF';
        }

        if (dot) {
            dot.className = `fab-status-dot ${isEnabled ? 'online' : 'paused'}`;
            dot.title = isEnabled ? "Say 'Hey Relate' to activate" : "Wake word paused (click mic)";
        }
    }

    function scrollChatToBottom() {
        const body = document.getElementById('va-chat-body');
        if (body) {
            setTimeout(() => {
                body.scrollTop = body.scrollHeight;
            }, 60);
        }
    }

    function getProductThumbnail(prod) {
        const fallback = 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=500&auto=format&fit=crop&q=60';
        if (!prod || !prod.Image) return fallback;
        const first = String(prod.Image).split(',')[0].trim();
        return (first.startsWith('http://') || first.startsWith('https://')) ? first : fallback;
    }

    function escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    // -------------------------------------------------------------------------
    // PANEL CONTROLS & EVENT BINDINGS
    // -------------------------------------------------------------------------
    function openAssistantPanel() {
        const panel = document.getElementById('voice-assistant-panel');
        if (!panel) return;
        panel.classList.remove('hidden');
        state.isOpen = true;

        if (typeof gsap !== 'undefined') {
            gsap.fromTo(panel, 
                { opacity: 0, scale: 0.92, y: 20 }, 
                { opacity: 1, scale: 1, y: 0, duration: 0.35, ease: 'power2.out' }
            );
        }
        scrollChatToBottom();
    }

    function closeAssistantPanel() {
        const panel = document.getElementById('voice-assistant-panel');
        if (!panel) return;

        if (typeof gsap !== 'undefined') {
            gsap.to(panel, {
                opacity: 0,
                scale: 0.92,
                y: 20,
                duration: 0.22,
                ease: 'power2.in',
                onComplete: () => {
                    panel.classList.add('hidden');
                    state.isOpen = false;
                }
            });
        } else {
            panel.classList.add('hidden');
            state.isOpen = false;
        }

        stopSpeaking();
    }

    function setupEventListeners() {
        // Floating FAB button click
        const fab = document.getElementById('voice-assistant-fab');
        if (fab) {
            fab.addEventListener('click', () => {
                if (state.isOpen) {
                    closeAssistantPanel();
                } else {
                    openAssistantPanel();
                    // If recognition is ready, trigger one-shot query listen
                    if (state.speechSupported) {
                        triggerActiveVoiceInput();
                    }
                }
            });
        }

        // Close button
        const closeBtn = document.getElementById('va-close-btn');
        if (closeBtn) closeBtn.addEventListener('click', closeAssistantPanel);

        // Mic Button in Assistant input bar
        const micBtn = document.getElementById('va-mic-btn');
        if (micBtn) {
            micBtn.addEventListener('click', () => {
                if (state.isListening) {
                    state.isListening = false;
                    updateListeningVisuals(false);
                    hideLiveTranscription();
                } else {
                    triggerActiveVoiceInput();
                }
            });
        }

        // Text input submission
        const inputField = document.getElementById('va-text-input');
        const sendBtn = document.getElementById('va-send-btn');

        function submitTextInput() {
            if (!inputField) return;
            const text = inputField.value.trim();
            if (text) {
                inputField.value = '';
                handleQuery(text);
            }
        }

        if (sendBtn) sendBtn.addEventListener('click', submitTextInput);
        if (inputField) {
            inputField.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    submitTextInput();
                }
            });
        }

        // Quick Suggestion Chips
        document.querySelectorAll('.va-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                const query = chip.getAttribute('data-query');
                if (query) handleQuery(query);
            });
        });

        // Wake word toggle button
        const wakeToggle = document.getElementById('va-wake-toggle-btn');
        if (wakeToggle) {
            wakeToggle.addEventListener('click', () => {
                state.settings.wakeWordEnabled = !state.settings.wakeWordEnabled;
                saveSettings();
                updateWakeWordStatus();
                if (state.settings.wakeWordEnabled) {
                    if (state.isSpeaking) {
                        stopSpeaking();
                    }
                    clearTimeout(state.restartRecognitionTimeout);
                    state.isWakeWordActive = false;
                    if (!state.recognition) {
                        initSpeechRecognition();
                    }
                    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia && !state.hasMicPermission) {
                        navigator.mediaDevices.getUserMedia({ audio: true })
                            .then(stream => {
                                state.hasMicPermission = true;
                                stream.getTracks().forEach(t => t.stop());
                                startRecognition();
                            })
                            .catch(() => startRecognition());
                    } else {
                        startRecognition();
                        setTimeout(() => {
                            if (state.settings.wakeWordEnabled && !state.isWakeWordActive && !state.isSpeaking) {
                                startRecognition();
                            }
                        }, 450);
                    }
                    setAssistantState('idle', 'Ready • Say "Hey Relate"');
                    if (window.RelateApp && typeof window.RelateApp.showToast === 'function') {
                        window.RelateApp.showToast("Wake word listening is now ON (Say 'Hey Relate')", "info");
                    }
                } else {
                    stopRecognition();
                    setAssistantState('idle', 'Wake word paused • Tap mic to speak');
                    if (window.RelateApp && typeof window.RelateApp.showToast === 'function') {
                        window.RelateApp.showToast("Wake word listening paused", "info");
                    }
                }
            });
        }

        // Voice Settings popover toggle
        const settingsBtn = document.getElementById('va-settings-btn');
        const settingsPopover = document.getElementById('va-settings-popover');
        const closeSettingsBtn = document.getElementById('va-close-settings-btn');
        const saveSettingsBtn = document.getElementById('va-save-settings-btn');

        function toggleSettings(show) {
            if (!settingsPopover) return;
            settingsPopover.classList.toggle('hidden', !show);
        }

        if (settingsBtn) {
            settingsBtn.addEventListener('click', () => {
                const isHidden = settingsPopover.classList.contains('hidden');
                toggleSettings(isHidden);
            });
        }
        if (closeSettingsBtn) closeSettingsBtn.addEventListener('click', () => toggleSettings(false));
        if (saveSettingsBtn) closeSettingsBtn.addEventListener('click', () => toggleSettings(false));

        // Voice selection change
        const voiceSelect = document.getElementById('va-voice-select');
        if (voiceSelect) {
            voiceSelect.addEventListener('change', () => {
                const selectedURI = voiceSelect.value;
                const match = state.voices.find(v => v.voiceURI === selectedURI);
                if (match) {
                    state.settings.voiceURI = match.voiceURI;
                    state.settings.voiceName = match.name;
                    state.settings.lang = match.lang;
                } else {
                    state.settings.voiceURI = '';
                    state.settings.voiceName = '';
                }
                saveSettings();
            });
        }

        // Sliders (Rate & Pitch)
        const rateSlider = document.getElementById('va-rate-slider');
        const rateVal = document.getElementById('va-rate-val');
        if (rateSlider && rateVal) {
            rateSlider.value = state.settings.rate || 1.0;
            rateVal.textContent = `${rateSlider.value}x`;
            rateSlider.addEventListener('input', () => {
                state.settings.rate = parseFloat(rateSlider.value);
                rateVal.textContent = `${state.settings.rate.toFixed(2)}x`;
                saveSettings();
            });
        }

        const pitchSlider = document.getElementById('va-pitch-slider');
        const pitchVal = document.getElementById('va-pitch-val');
        if (pitchSlider && pitchVal) {
            pitchSlider.value = state.settings.pitch || 1.0;
            pitchVal.textContent = `${pitchSlider.value}x`;
            pitchSlider.addEventListener('input', () => {
                state.settings.pitch = parseFloat(pitchSlider.value);
                pitchVal.textContent = `${state.settings.pitch.toFixed(2)}x`;
                saveSettings();
            });
        }

        // Test Voice button
        const testVoiceBtn = document.getElementById('va-test-voice-btn');
        if (testVoiceBtn) {
            testVoiceBtn.addEventListener('click', () => {
                speak("Hello! I am Relate AI. This is how I will sound when guiding your shopping on Relate.");
            });
        }

        // Stop speaking button
        const stopSpeechBtn = document.getElementById('va-stop-speech-btn');
        if (stopSpeechBtn) {
            stopSpeechBtn.addEventListener('click', stopSpeaking);
        }

        // Mute / Unmute button
        const muteBtn = document.getElementById('va-mute-btn');
        function updateMuteVisuals() {
            if (!muteBtn) return;
            const icon = muteBtn.querySelector('i');
            if (icon) {
                icon.className = state.isMuted ? 'fa-solid fa-volume-xmark' : 'fa-solid fa-volume-high';
            }
            muteBtn.title = state.isMuted ? 'Unmute Voice Output' : 'Mute Voice Output';
        }
        updateMuteVisuals();
        if (muteBtn) {
            muteBtn.addEventListener('click', () => {
                state.isMuted = !state.isMuted;
                state.settings.muted = state.isMuted;
                saveSettings();
                if (state.isMuted) stopSpeaking();
                updateMuteVisuals();
            });
        }

        // Replay Last Response button
        const replayBtn = document.getElementById('va-replay-btn');
        if (replayBtn) {
            replayBtn.addEventListener('click', () => {
                if (state.lastReplyText) {
                    state.isMuted = false;
                    updateMuteVisuals();
                    speak(state.lastReplyText);
                }
            });
        }

        // Clear Chat button
        const clearChatBtn = document.getElementById('va-clear-btn');
        if (clearChatBtn) {
            clearChatBtn.addEventListener('click', () => {
                const msgBox = document.getElementById('va-messages');
                if (msgBox) {
                    msgBox.innerHTML = `
                        <div class="va-msg va-msg-assistant">
                            <div class="va-msg-bubble">
                                <p>Conversation cleared. How can I help you shop today?</p>
                            </div>
                        </div>
                    `;
                }
                state.lastRecommendedProduct = null;
                state.lastReplyText = '';
                let customerId = null;
                if (window.RelateApp && typeof window.RelateApp.getCurrentUser === 'function') {
                    const user = window.RelateApp.getCurrentUser();
                    if (user && user.customer_id) customerId = user.customer_id;
                }
                fetch('/api/assistant/clear', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        customer_id: customerId,
                        session_id: customerId ? `user_${customerId}` : state.sessionId
                    })
                }).catch(() => {});
                setAssistantState('idle');
            });
        }
    }

    function triggerActiveVoiceInput() {
        if (!state.speechSupported) {
            if (window.RelateApp && typeof window.RelateApp.showToast === 'function') {
                window.RelateApp.showToast('Speech recognition is not available in this browser. Please type your query.', 'error');
            }
            return;
        }

        // Cancel any ongoing assistant speech before listening so mic doesn't get blocked
        if (state.isSpeaking) {
            stopSpeaking();
        }
        clearTimeout(state.interimQueryTimeout);
        playChime('wake');
        state.isListening = true;
        updateListeningVisuals(true);
        setAssistantState('listening', 'Listening... speak your request');
        showLiveTranscription("Listening...");

        if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia && !state.hasMicPermission) {
            navigator.mediaDevices.getUserMedia({ audio: true })
                .then(stream => {
                    state.hasMicPermission = true;
                    stream.getTracks().forEach(t => t.stop());
                    startRecognition();
                })
                .catch(() => {
                    startRecognition();
                });
        } else {
            startRecognition();
        }
        resetSilenceTimer();
    }

    function saveSettings() {
        try {
            localStorage.setItem('relate_voice_settings', JSON.stringify(state.settings));
        } catch (e) {}
    }

    // -------------------------------------------------------------------------
    // INITIALIZATION ON DOM READY
    // -------------------------------------------------------------------------
    function initVoiceAssistant() {
        initSpeechSynthesis();
        setupEventListeners();
        initSpeechRecognition();
        updateWakeWordStatus();

        // Check real backend AI / Ollama availability status
        fetch('/api/assistant/status')
            .then(res => res.ok ? res.json() : null)
            .then(status => {
                if (status && status.status_label) {
                    state.aiStatusLabel = status.status_label;
                    setAssistantState('idle');
                }
            })
            .catch(() => {});

        // Enable microphone listening seamlessly upon first user gesture (Chrome autoplay policy compliance)
        const onFirstInteraction = () => {
            if (state.settings.wakeWordEnabled && !state.isWakeWordActive && state.speechSupported) {
                startRecognition();
            }
            document.removeEventListener('click', onFirstInteraction);
            document.removeEventListener('keydown', onFirstInteraction);
            document.removeEventListener('touchstart', onFirstInteraction);
        };
        document.addEventListener('click', onFirstInteraction);
        document.addEventListener('keydown', onFirstInteraction);
        document.addEventListener('touchstart', onFirstInteraction);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initVoiceAssistant);
    } else {
        initVoiceAssistant();
    }

})();
