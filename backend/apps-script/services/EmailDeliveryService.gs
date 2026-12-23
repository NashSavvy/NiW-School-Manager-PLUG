/**
 * NiW email delivery adapter.
 *
 * Initial provider: Google Apps Script MailApp, authorised by
 * niwtechnologies@gmail.com. Do not invoke this from an unauthenticated
 * browser request. Invitation delivery will call this adapter only after
 * server-side invitation validation and HMAC-proxy verification.
 *
 * Future providers (including Resend) should implement the same logical
 * sendEmail contract behind the Vercel server adapter. Firebase remains the
 * identity provider and is independent of the email transport.
 */
var NIW_EMAIL_CONFIG_ = Object.freeze({
  SENDER_PROPERTY: 'NIW_GMAIL_SENDER_EMAIL',
  EXPECTED_SENDER: 'niwtechnologies@gmail.com',
});

function getNiWEmailSender_() {
  var expected = NIW_EMAIL_CONFIG_.EXPECTED_SENDER;
  var configured = String(PropertiesService.getScriptProperties().getProperty(
    NIW_EMAIL_CONFIG_.SENDER_PROPERTY) || '').trim().toLowerCase();
  var effective = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();

  if (configured !== expected) {
    throw apiError_('EMAIL_SENDER_NOT_CONFIGURED',
      'NiW email delivery has not been configured by the system administrator.');
  }
  if (effective !== expected) {
    throw apiError_('EMAIL_SENDER_ACCOUNT_MISMATCH',
      'The email service must be authorised by the designated NiW email account.');
  }
  return effective;
}

/**
 * Sends a plain-text and HTML message through the authorised NiW Gmail account.
 * This is intentionally private to the Apps Script service layer.
 */
function sendNiWEmail_(message) {
  var sender = getNiWEmailSender_();
  var recipient = String(message && message.to || '').trim().toLowerCase();
  var subject = String(message && message.subject || '').trim();
  var textBody = String(message && message.textBody || '');
  var htmlBody = String(message && message.htmlBody || '');

  if (!recipient || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(recipient) ||
      recipient.length > 254) {
    throw apiError_('EMAIL_RECIPIENT_INVALID', 'The invitation recipient address is invalid.');
  }
  if (!subject || subject.length > 180 || !textBody || textBody.length > 12000 ||
      !htmlBody || htmlBody.length > 20000) {
    throw apiError_('EMAIL_CONTENT_INVALID', 'The email content could not be validated.');
  }
  if (MailApp.getRemainingDailyQuota() < 1) {
    throw apiError_('EMAIL_DAILY_QUOTA_EXHAUSTED',
      'NiW has reached its available email sending limit for today.');
  }

  MailApp.sendEmail({
    to: recipient,
    subject: subject,
    body: textBody,
    htmlBody: htmlBody,
    name: 'NiW Technologies',
    replyTo: sender,
  });
  return { sent: true, provider: 'GOOGLE_MAIL_APP', recipient: recipient };
}

/**
 * TEST-only sender check. Run manually in the Apps Script editor while signed
 * in as niwtechnologies@gmail.com. It sends only to that same account.
 *
 * Before running, set Script Property NIW_GMAIL_SENDER_EMAIL to
 * niwtechnologies@gmail.com and accept the MailApp permission prompt.
 */
function runNiWEmailSenderAuthorizationTest() {
  var sender = getNiWEmailSender_();
  var quota = MailApp.getRemainingDailyQuota();
  if (quota < 1) throw apiError_('EMAIL_DAILY_QUOTA_EXHAUSTED',
    'No email sending quota remains for this account today.');

  MailApp.sendEmail({
    to: sender,
    subject: 'NiW School Manager — TEST email sender verification',
    body: 'This is a TEST message confirming that NiW School Manager can send email through the authorised NiW Gmail account. No school administrator has been invited.',
    name: 'NiW Technologies',
    replyTo: sender,
  });
  return {
    status: 'PASS',
    provider: 'GOOGLE_MAIL_APP',
    sender: sender,
    recipient: sender,
    remainingDailyQuota: MailApp.getRemainingDailyQuota(),
    note: 'TEST message sent only to the NiW Gmail account. No school invitation was sent.',
  };
}
