const BUSINESS_EMAIL = "servicesa947@gmail.com";

export default function ContactForm() {
  const subject = encodeURIComponent(
    "Business Enquiry - Clarioft Technologies"
  );

  const body = encodeURIComponent(
    "Hello Clarioft Technologies,\n\n" +
    "I would like to discuss a technology solution for my business.\n\n" +
    "MY DETAILS\n" +
    "Name:\n" +
    "Business / Organisation:\n" +
    "Email / Phone:\n\n" +
    "MY ENQUIRY\n" +
    "Service required:\n" +
    "Current challenge:\n" +
    "What I would like to achieve:\n" +
    "Additional details:\n\n" +
    "Thank you."
  );

  const emailLink = `mailto:${BUSINESS_EMAIL}?subject=${subject}&body=${body}`;

  return (
    <div className="contact-enquiry-card">
      <span className="eyebrow">LET'S WORK TOGETHER</span>

      <h2>Let's bring your idea to life.</h2>

      <p>
        Tell us about your business, the challenge you're facing, or
        the solution you have in mind. We'll be happy to discuss how
        technology can help.
      </p>

      <div className="contact-email-direct">
        <span>GET IN TOUCH</span>

        <a
          href={emailLink}
          className="contact-email-address"
          aria-label="Email Clarioft Technologies"
        >
          {BUSINESS_EMAIL}
        </a>

        <p>
          Click below to send us your enquiry by email.
        </p>
      </div>

      <a
        className="contact-submit-button contact-email-button"
        href={emailLink}
      >
        Send us an enquiry
        <span aria-hidden="true">↗</span>
      </a>

      <p className="contact-form-note">
        You can also reach us through WhatsApp for a direct conversation.
      </p>
    </div>
  );
}
