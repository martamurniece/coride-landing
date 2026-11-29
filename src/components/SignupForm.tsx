'use client';

import { useState, useRef, useEffect, useCallback, useId } from 'react';
import { useLocale } from '@/i18n/LocaleProvider';
import { localePath } from '@/i18n/metadata';
import { CALENDLY_URL } from '@/lib/constants';

type Branch = 'individual' | 'employer';
type FormStatus = 'idle' | 'submitting' | 'success' | 'error';
type FieldName = 'name' | 'email' | 'company' | 'consent';

export function SignupForm() {
  const { t, locale } = useLocale();
  const [branch, setBranch] = useState<Branch>('individual');
  const [status, setStatus] = useState<FormStatus>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [consent, setConsent] = useState(false);
  const [invalid, setInvalid] = useState<FieldName[]>([]);
  const uid = useId();
  const ids = {
    who: `${uid}-who`,
    name: `${uid}-name`,
    email: `${uid}-email`,
    company: `${uid}-company`,
    error: `${uid}-error`,
  };
  const stageRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const sizeStage = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const active = stage.querySelector('.branch.active') as HTMLElement | null;
    if (active) {
      // Use the fractional height and round up so the last line is never clipped
      // by the stage's overflow: hidden.
      stage.style.height = `${Math.ceil(active.getBoundingClientRect().height)}px`;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    // Measure after the next frame so layout is fully settled.
    const raf = requestAnimationFrame(() => {
      if (!cancelled) sizeStage();
    });
    window.addEventListener('resize', sizeStage);

    // Re-measure once web fonts have loaded — they swap in async and can make
    // content (e.g. the mono email note) taller than the initial measurement.
    if (typeof document !== 'undefined' && 'fonts' in document) {
      document.fonts.ready.then(() => {
        if (!cancelled) sizeStage();
      });
    }

    // Keep the stage in sync if the active branch's content changes size.
    const stage = stageRef.current;
    const active = stage?.querySelector('.branch.active') as HTMLElement | null;
    const ro = active ? new ResizeObserver(() => sizeStage()) : null;
    if (active && ro) ro.observe(active);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener('resize', sizeStage);
    };
  }, [branch, sizeStage, t]);

  // Re-measure when status changes (success message replaces form fields)
  useEffect(() => {
    sizeStage();
  }, [status, sizeStage]);

  // The submit button disappears on success, so move focus to the message
  // that replaces it; otherwise keyboard and screen reader users are lost (WCAG 4.1.3).
  const successRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (status === 'success') successRef.current?.focus();
  }, [status]);

  const handleBranchChange = (b: Branch) => {
    setBranch(b);
    setStatus('idle');
    setErrorMsg('');
    setInvalid([]);
  };

  // Mark the fields in error and move focus to the first one, so the error is
  // identified in text, announced, and reachable (WCAG 3.3.1).
  const flagInvalid = (fields: FieldName[], msg: string) => {
    setInvalid(fields);
    setErrorMsg(msg);
    setStatus('error');
    const first = fields[0];
    const form = formRef.current;
    if (!first || !form) return;
    const el = first === 'consent'
      ? (form.querySelector('input[type="checkbox"]') as HTMLInputElement | null)
      : (form.querySelector(`input[name="${first}"]`) as HTMLInputElement | null);
    el?.focus();
  };

  const handleSubmit = async () => {
    if (status === 'submitting') return;

    const form = formRef.current;
    if (!form) return;

    // Honeypot field value
    const honeypot = (form.querySelector('input[name="website"]') as HTMLInputElement)?.value ?? '';

    const name = (form.querySelector('input[name="name"]') as HTMLInputElement)?.value ?? '';
    const email = (form.querySelector('input[name="email"]') as HTMLInputElement)?.value ?? '';
    const company = (form.querySelector('input[name="company"]') as HTMLInputElement)?.value ?? '';

    const empty = (['name', 'email', 'company'] as const).filter(
      (f) => !{ name, email, company }[f].trim(),
    );
    if (empty.length) {
      flagInvalid(empty, t.signup.errors.required);
      return;
    }

    if (!consent) {
      flagInvalid(['consent'], t.signup.errors.consent);
      return;
    }

    setStatus('submitting');
    setErrorMsg('');
    setInvalid([]);

    const payload = { role: 'individual', name, email, company, consent: true, website: honeypot };

    try {
      const res = await fetch('/api/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok) {
        setErrorMsg(data.error ?? t.signup.errors.generic);
        setStatus('error');
        return;
      }

      setStatus('success');
    } catch {
      setErrorMsg(t.signup.errors.generic);
      setStatus('error');
    }
  };

  const handleBookCall = () => {
    window.open(CALENDLY_URL, '_blank', 'noopener,noreferrer');
  };

  return (
    <section className="signup" id="signup">
      <div className="secHead">
        <h2>{t.signup.title}</h2>
      </div>
      <p className="signupSubhead">{t.signup.subhead}</p>

      <form className="formCard" ref={formRef} onSubmit={(e) => e.preventDefault()}>
        {/* Honeypot — hidden from real users, bots will fill it */}
        <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px', tabIndex: -1 } as React.CSSProperties}>
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </div>

        {status !== 'success' && (
          <>
            <div className="radioLabel" id={ids.who}>{t.signup.signingUpAs}</div>
            <div className="radioOpts" role="radiogroup" aria-labelledby={ids.who}>
              <RadioOption
                value="individual"
                title={t.signup.branches.individual.title}
                desc={t.signup.branches.individual.desc}
                checked={branch === 'individual'}
                onChange={() => handleBranchChange('individual')}
              />
              <RadioOption
                value="employer"
                title={t.signup.branches.employer.title}
                desc={t.signup.branches.employer.desc}
                checked={branch === 'employer'}
                onChange={() => handleBranchChange('employer')}
              />
            </div>
          </>
        )}

        <div className={`formStage${status === 'success' ? ' formStageSuccess' : ''}`} ref={stageRef}>
          {/* Individual */}
          <div className={`branch ${branch === 'individual' ? 'active' : ''}`} inert={branch !== 'individual'}>
            {status === 'success' && branch === 'individual' ? (
              <div className="formSuccess" ref={successRef} role="status" tabIndex={-1}>
                <p>{t.signup.success}</p>
                <button className="formCta formCtaBack" type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
                  {t.signup.backToTop} <span className="arr">↑</span>
                </button>
              </div>
            ) : (
              <>
                <div className="field">
                  <label htmlFor={ids.name}>{t.signup.fields.name}</label>
                  <input
                    id={ids.name}
                    type="text"
                    name="name"
                    autoComplete="name"
                    required
                    aria-invalid={invalid.includes('name') || undefined}
                    aria-describedby={invalid.includes('name') ? ids.error : undefined}
                    placeholder="Jānis Bērziņš"
                    onChange={() => { if (invalid.includes('name')) setInvalid((v) => v.filter((x) => x !== 'name')); }}
                  />
                </div>
                <div className="field">
                  <label htmlFor={ids.email}>{t.signup.fields.email}</label>
                  <input
                    id={ids.email}
                    type="email"
                    name="email"
                    autoComplete="email"
                    required
                    aria-invalid={invalid.includes('email') || undefined}
                    aria-describedby={invalid.includes('email') ? ids.error : undefined}
                    placeholder="janis@example.lv"
                    onChange={() => { if (invalid.includes('email')) setInvalid((v) => v.filter((x) => x !== 'email')); }}
                  />
                </div>
                <div className="field">
                  <label htmlFor={ids.company}>{t.signup.fields.company}</label>
                  <input
                    id={ids.company}
                    type="text"
                    name="company"
                    autoComplete="organization"
                    required
                    aria-invalid={invalid.includes('company') || undefined}
                    aria-describedby={invalid.includes('company') ? ids.error : undefined}
                    placeholder={t.signup.fields.companyPlaceholder}
                    onChange={() => { if (invalid.includes('company')) setInvalid((v) => v.filter((x) => x !== 'company')); }}
                  />
                </div>

                <label className="consentRow">
                  <input
                    type="checkbox"
                    checked={consent}
                    aria-invalid={invalid.includes('consent') || undefined}
                    aria-describedby={invalid.includes('consent') ? ids.error : undefined}
                    onChange={(e) => {
                      setConsent(e.target.checked);
                      if (invalid.includes('consent')) setInvalid((v) => v.filter((x) => x !== 'consent'));
                      if (status === 'error' && invalid.every((x) => x === 'consent')) setErrorMsg('');
                    }}
                  />
                  <span className="consentText">
                    {t.signup.consentBefore}{' '}
                    <a href={localePath(locale, '/privacy')} target="_blank" rel="noopener noreferrer">{t.signup.consentLink}</a>
                    {t.signup.consentAfter}
                  </span>
                </label>

                {status === 'error' && errorMsg && (
                  <div className="formError" id={ids.error} role="alert">{errorMsg}</div>
                )}

                <button
                  className="formCta"
                  type="button"
                  disabled={status === 'submitting'}
                  onClick={handleSubmit}
                >
                  {status === 'submitting' ? t.signup.submitting : (
                    <>{t.signup.submit} <span className="arr">→</span></>
                  )}
                </button>
              </>
            )}
          </div>

          {/* Employer */}
          <div className={`branch ${branch === 'employer' ? 'active' : ''}`} inert={branch !== 'employer'}>
            <p className="branchMsg">{t.signup.employerMsg}</p>
            <button className="formCta" type="button" onClick={handleBookCall}>
              {t.signup.bookCall} <span className="arr">→</span>
            </button>
            <div className="emailNote">
              {t.signup.emailNote} <a href="mailto:info@coride.org">info@coride.org</a>
            </div>
          </div>
        </div>
      </form>
    </section>
  );
}

function RadioOption({
  value,
  title,
  desc,
  checked,
  onChange,
}: {
  value: string;
  title: string;
  desc: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label className={`ropt ${checked ? 'selected' : ''}`}>
      <input type="radio" name="who" value={value} checked={checked} onChange={onChange} />
      <span className="rmeta">
        <span className="rtitle">{title}</span>
        <span className="rdesc">{desc}</span>
      </span>
    </label>
  );
}
