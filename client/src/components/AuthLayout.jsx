import styles from './AuthLayout.module.css';

function TaskBoardLogoMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="5" height="11" rx="1.2" fill="currentColor" />
      <rect x="9" y="2" width="5" height="7.5" rx="1.2" fill="currentColor" />
    </svg>
  );
}

export default function AuthLayout({ title, subtitle, children }) {
  return (
    <main className={styles.page}>
      <section className={styles.card} aria-label={title}>
        <div className={styles.brandHeader}>
          <span className={styles.logoBox} aria-hidden="true">
            <TaskBoardLogoMark />
          </span>
          <span className={styles.brandName}>TaskBoard</span>
        </div>

        <h1 className={styles.title}>{title}</h1>
        {subtitle && <p className={styles.subtitle}>{subtitle}</p>}

        {children}
      </section>

      <p className={styles.footerNote}>
        TaskBoard &middot; Visual workflow management &amp; board automation
      </p>
    </main>
  );
}
