import './BrandLogo.css';

export default function BrandLogo() {
  return (
    <span className="brand-logo">
      <svg
        className="brand-logo-icon"
        viewBox="0 0 36 30"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* Outer cover / layered page rim */}
        <path
          d="M5.5 8.5L3 9.5V23.2C7.8 21.6 13.4 22.1 18 25.5C22.6 22.1 28.2 21.6 33 23.2V9.5L30.5 8.5"
          fill="#171717"
          stroke="#FAFAF9"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Left open page */}
        <path
          d="M18 8C14.8 4.9 10 4.3 5.5 6.2V20.2C10 18.7 14.8 19.6 18 23.2V8Z"
          fill="#171717"
          stroke="#FAFAF9"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Right open page */}
        <path
          d="M18 8C21.2 4.9 26 4.3 30.5 6.2V20.2C26 18.7 21.2 19.6 18 23.2V8Z"
          fill="#171717"
          stroke="#FAFAF9"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Amber bookmark accent on the right page */}
        <path
          d="M20.8 8.3L25.6 7.3V13.8L20.8 14.8V8.3Z"
          fill="#F5B942"
        />
      </svg>
      <span className="brand-logo-wordmark">
        <span className="brand-logo-primary">Track&amp;</span>
        <span className="brand-logo-accent">Learn</span>
      </span>
    </span>
  );
}
