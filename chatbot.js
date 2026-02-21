/* ═══════════════════════════════════════════════════
   DentaCare Chatbot — Logic
   ═══════════════════════════════════════════════════ */

document.addEventListener('DOMContentLoaded', () => {

    // ─── DOM Elements ───
    const body = document.body;

    // Create Chatbot Elements
    const chatBtn = document.createElement('button');
    chatBtn.className = 'chatbot-btn';
    chatBtn.innerHTML = '<i class="ph-fill ph-chat-circle-dots"></i>';
    chatBtn.setAttribute('aria-label', 'Open Support Chat');

    const chatWindow = document.createElement('div');
    chatWindow.className = 'chatbot-window';
    chatWindow.innerHTML = `
        <div class="chatbot-header">
            <div class="chatbot-header__info">
                <div class="chatbot-avatar">${CHATBOT_CONFIG.BOT_AVATAR}</div>
                <div class="chatbot-title">
                    <h4>${CHATBOT_CONFIG.BOT_NAME}</h4>
                    <p>Online • Replies Instantly</p>
                </div>
            </div>
            <button class="chatbot-close" aria-label="Close Chat"><i class="ph ph-x"></i></button>
        </div>
        <div class="chatbot-messages" id="chatMessages"></div>
        <div class="chatbot-input">
            <textarea id="chatInput" placeholder="${CHATBOT_CONFIG.PLACEHOLDER_TEXT}" rows="1"></textarea>
            <button id="chatSend" class="chatbot-send" aria-label="Send Message" disabled>
                <i class="ph-fill ph-paper-plane-right"></i>
            </button>
        </div>
    `;

    body.appendChild(chatBtn);
    body.appendChild(chatWindow);

    const messagesContainer = document.getElementById('chatMessages');
    const input = document.getElementById('chatInput');
    const sendBtn = document.getElementById('chatSend');
    const closeBtn = chatWindow.querySelector('.chatbot-close');

    // ─── State ───
    let isOpen = false;
    let isTyping = false;
    let conversationHistory = [
        { role: "system", content: CHATBOT_CONFIG.SYSTEM_PROMPT }
    ];

    // Load history from session storage if exists
    const storedHistory = sessionStorage.getItem('dentaChatHistory');
    if (storedHistory) {
        // Parse and restore UI
        const history = JSON.parse(storedHistory);
        // We only want to restore user/assistant messages to the UI, but keep system prompt in logic
        history.forEach(msg => {
            if (msg.role !== 'system') {
                appendMessage(msg.role, msg.content, false);
            }
        });
        conversationHistory = history;
    } else {
        // Show welcome message
        appendMessage('assistant', CHATBOT_CONFIG.WELCOME_MESSAGE, false);
        conversationHistory.push({ role: "assistant", content: CHATBOT_CONFIG.WELCOME_MESSAGE });
        saveHistory();
    }

    // ─── Functions ───

    function toggleChat() {
        isOpen = !isOpen;
        chatWindow.classList.toggle('active', isOpen);
        chatBtn.classList.toggle('active', isOpen);

        if (isOpen) {
            chatBtn.innerHTML = '<i class="ph ph-x"></i>';
            setTimeout(() => input.focus(), 300);
            scrollToBottom();
        } else {
            chatBtn.innerHTML = '<i class="ph-fill ph-chat-circle-dots"></i>';
        }
    }

    function scrollToBottom() {
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }

    function formatTime() {
        return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }

    function appendMessage(role, text, save = true) {
        // Check for hidden JSON block in assistant messages
        let displayText = text;

        if (role === 'assistant' && text.includes('<!--APPOINTMENT_DATA:')) {
            const parts = text.split('<!--APPOINTMENT_DATA:');
            displayText = parts[0].trim();
            const jsonStr = parts[1].split('-->')[0];

            try {
                const appointmentData = JSON.parse(jsonStr);
                submitAppointmentToSheet(appointmentData);
            } catch (e) {
                console.error('Error parsing appointment JSON', e);
            }
        }

        // Convert simple markdown to HTML
        displayText = displayText
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>') // Bold
            .replace(/\n/g, '<br>'); // Newlines

        const msgDiv = document.createElement('div');
        msgDiv.className = `message message--${role === 'assistant' ? 'bot' : 'user'}`;
        msgDiv.innerHTML = `
            ${displayText}
            <span class="message-time">${formatTime()}</span>
        `;

        messagesContainer.appendChild(msgDiv);
        scrollToBottom();

        if (save) {
            conversationHistory.push({ role, content: text });
            saveHistory();
        }
    }

    function saveHistory() {
        // Limit history to last 20 messages to prevent token limits
        if (conversationHistory.length > 20) {
            const system = conversationHistory[0];
            const recent = conversationHistory.slice(-19);
            conversationHistory = [system, ...recent];
        }
        sessionStorage.setItem('dentaChatHistory', JSON.stringify(conversationHistory));
    }

    function showTypingIndicator() {
        const indicator = document.createElement('div');
        indicator.className = 'typing-indicator';
        indicator.id = 'typingIndicator';
        indicator.innerHTML = `
            <div class="typing-dot"></div>
            <div class="typing-dot"></div>
            <div class="typing-dot"></div>
        `;
        messagesContainer.appendChild(indicator);
        scrollToBottom();
        isTyping = true;
    }

    function hideTypingIndicator() {
        const indicator = document.getElementById('typingIndicator');
        if (indicator) indicator.remove();
        isTyping = false;
    }

    async function submitAppointmentToSheet(data) {
        if (!CHATBOT_CONFIG.GOOGLE_SHEETS_URL || CHATBOT_CONFIG.GOOGLE_SHEETS_URL.includes('YOUR_GOOGLE_SHEETS')) {
            console.warn('Google Sheets URL not configured');
            return;
        }

        try {
            await fetch(CHATBOT_CONFIG.GOOGLE_SHEETS_URL, {
                method: 'POST',
                mode: 'no-cors', // standard for Google Apps Script Web Apps
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(data)
            });
            console.log('Appointment sent to Sheets');
        } catch (error) {
            console.error('Error sending to Sheets', error);
        }
    }

    async function handleUserMessage() {
        const text = input.value.trim();
        if (!text || isTyping) return;

        // Reset input
        input.value = '';
        input.style.height = 'auto';
        sendBtn.disabled = true;

        // Append user message
        appendMessage('user', text);

        // Show typing
        showTypingIndicator();

        // Call DeepSeek API
        try {
            if (!CHATBOT_CONFIG.DEEPSEEK_API_KEY || CHATBOT_CONFIG.DEEPSEEK_API_KEY.includes('YOUR_DEEPSEEK')) {
                throw new Error("API Key not configured");
            }

            const response = await fetch(CHATBOT_CONFIG.DEEPSEEK_API_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${CHATBOT_CONFIG.DEEPSEEK_API_KEY}`
                },
                body: JSON.stringify({
                    model: CHATBOT_CONFIG.DEEPSEEK_MODEL,
                    messages: conversationHistory,
                    temperature: 0.7,
                    max_tokens: 500
                })
            });

            if (!response.ok) {
                const errData = await response.json();
                throw new Error(errData.error?.message || 'API Error');
            }

            const data = await response.json();
            const botReply = data.choices[0].message.content;

            hideTypingIndicator();
            appendMessage('assistant', botReply);

        } catch (error) {
            hideTypingIndicator();
            console.error(error);
            appendMessage('assistant', `I'm having trouble connecting right now. Please try again later. (Error: ${error.message})`, false);
        }
    }

    // ─── Event Listeners ───

    chatBtn.addEventListener('click', toggleChat);
    closeBtn.addEventListener('click', toggleChat);

    sendBtn.addEventListener('click', handleUserMessage);

    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleUserMessage();
        }
    });

    input.addEventListener('input', () => {
        sendBtn.disabled = input.value.trim().length === 0;

        // Auto-expand textarea
        input.style.height = 'auto';
        input.style.height = input.scrollHeight + 'px';
    });
});
