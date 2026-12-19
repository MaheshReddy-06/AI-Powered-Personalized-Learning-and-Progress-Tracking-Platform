import bookLogo from '../assets/tracklearn-book-logo.png';
import './BrandLogo.css';

export default function BrandLogo() {
  return (
    <span className="brand-logo">
      <img
        src={bookLogo}
        alt="Track&Learn"
        className="brand-logo-img"
      />
    </span>
  );
}
