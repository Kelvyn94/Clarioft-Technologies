"use client";

import { useState, type FormEvent } from "react";

const FORMSPREE_ENDPOINT = "https://formspree.io/f/xgayejvd";
const BUSINESS_EMAIL = "servicesa947@gmail.com";

type SubmissionStatus = "idle" | "submitting" | "success" | "error";

export default function ContactForm() {
  const [status, setStatus] = useState<SubmissionStatus>("idle");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = event.currentTarget;
    setStatus("submitting");

    try {
      const response = await fetch(FORMSPREE_ENDPOINT, {
        method: "POST",
        body: new FormData(form),
        headers: {
          Accept: "application/json",
        },
      });

      if (!response.ok) {
        setStatus("error");
        return;
      }

      form.reset();
      setStatus("success");
    } catch {
      setStatus("error");
    }
  }

  return (
    <div className="contact-enquiry-card">
      <span className="eyebrow">LET&apos;S WORK TOGETHER</span>

      <h2>Let&apos;s bring your idea to life.</h2>

      <p className="contact-description">
        Tell us about your business, the challenge you&apos;re facing, or
        the solution you have in mind. We&apos;ll be happy to discuss how
        technology can help.
      </p>

      <form className="contact-form" onSubmit={handleSubmit}>
        <div className="contact-form-row">
          <label>
            Your name *
            <input
              type="text"
              name="name"
              placeholder="Enter your name"
              autoComplete="name"
              required
            />
          </label>

          <label>
            Business / Organisation
            <input
              type="text"
              name="business"
              placeholder="Your business name"
              autoComplete="organization"
            />
          </label>
        </div>

        <div className="contact-form-row">
          <label>
            Email address *
            <input
              type="email"
              name="email"
              placeholder="you@example.com"
              autoComplete="email"
              required
            />
          </label>

          <label>
            Phone number
            <input
              type="tel"
              name="phone"
              placeholder="+254..."
              autoComplete="tel"
            />
          </label>
        </div>

        <label>
          What service do you need? *
          <select name="service" defaultValue="" required>
            <option value="" disabled>
              Select a service
            </option>
            <option value="Business Management Systems">
              Business Management Systems
            </option>
            <option value="Custom Software Development">
              Custom Software Development
            </option>
            <option value="Website Design and Development">
              Website Design and Development
            </option>
            <option value="Workflow Automation">
              Workflow Automation
            </option>
            <option value="IT Support and Maintenance">
              IT Support and Maintenance
            </option>
            <option value="Other Enquiry">Other Enquiry</option>
          </select>
        </label>

        <label>
          Tell us about your project *
          <textarea
            name="message"
            placeholder="Describe your business challenge, what you need, or what you would like to achieve..."
            required
          />
        </label>

        <input
          type="text"
          name="_gotcha"
          className="contact-honeypot"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
        />

        <input
          type="hidden"
          name="_subject"
          value="New Business Enquiry - Clarioft Technologies"
        />

        <button
          type="submit"
          className="contact-submit-button"
          disabled={status === "submitting"}
        >
          {status === "submitting" ? "Sending your enquiry..." : "Send us an enquiry"}
          <span aria-hidden="true">↗</span>
        </button>

        {status === "success" && (
          <div className="contact-feedback contact-feedback-success" role="status">
            <strong>Thank you for contacting Clarioft!</strong>
            <p>
              Your enquiry has been submitted successfully. We appreciate
              your interest and look forward to speaking with you.
            </p>
          </div>
        )}

        {status === "error" && (
          <div className="contact-feedback contact-feedback-error" role="alert">
            <strong>We couldn&apos;t submit your enquiry.</strong>
            <p>
              Please check your connection and try again. You can also email
              us directly at {BUSINESS_EMAIL}.
            </p>
          </div>
        )}
      </form>

      <div className="contact-email-direct">
        <span>OR EMAIL US DIRECTLY</span>
        <a
          href={`mailto:${BUSINESS_EMAIL}`}
          className="contact-email-address"
        >
          {BUSINESS_EMAIL}
        </a>
      </div>

      <p className="contact-form-note">
        You can also reach us through WhatsApp for a direct conversation.
      </p>
    </div>
  );
}
