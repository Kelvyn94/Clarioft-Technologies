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
      <span className="eyebrow">PROJECT ENQUIRY</span>

      <h2>Tell us what your business needs.</h2>

      <p>
        Whether you need a business management system, custom software,
        a website or workflow automation, tell us what you want to improve.
        We can start by understanding your requirements.
      </p>

      <div className="contact-email-direct">
        <span>EMAIL OUR TEAM DIRECTLY</span>

        <a
          href={emailLink}
          className="contact-email-address"
          aria-label="Email Clarioft Technologies"
        >
          {BUSINESS_EMAIL}
        </a>

        <p>
          Your email application will open with a prepared enquiry.
          Add your details and send it to our team.
        </p>
      </div>

      <a
        className="contact-submit-button contact-email-button"
        href={emailLink}
      >
        Start your enquiry
        <span aria-hidden="true">↗</span>
      </a>

      <p className="contact-form-note">
        Prefer a quicker conversation? Use the WhatsApp button on this
        website to contact our team directly.
      </p>
    </div>
  );
}
