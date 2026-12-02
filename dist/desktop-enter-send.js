// On desktop, Enter submits chat messages and comments; Shift+Enter keeps a newline.
document.addEventListener('keydown', event => {
  if (window.innerWidth <= 760 || event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  const field = event.target;
  if (!(field instanceof HTMLElement)) return;

  let sendButton = null;
  if (field.matches('#message-body[contenteditable="true"]')) {
    sendButton = document.querySelector('#message-send');
  } else if (field.matches('textarea')) {
    const replyForm = field.closest('.feedback-reply-form');
    if (replyForm) {
      sendButton = replyForm.querySelector('[data-send-reply]');
    } else if (field.matches('.feedback-input')) {
      const compose = field.closest('.feedback-compose');
      const area = field.closest('.feedback-area');
      sendButton = compose?.querySelector('[data-send-feedback]')
        || area?.querySelector('[data-send-group-comment]');
    }
  }

  if (!sendButton || sendButton.disabled) return;
  event.preventDefault();
  sendButton.click();
});
