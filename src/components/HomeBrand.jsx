import React from 'react';
import logo from '../assets/logo.png';
import { useT } from '../i18n/index.jsx';

// The welcome at the top of Home: the logo, the name and one line.
export default function HomeBrand() {
    const t = useT();
    return (
        <div className="home-brand">
            <img src={logo} alt="" className="home-brand-logo" />
            <h1 className="hero-title home-brand-title" dir="auto">{t('home.title')}</h1>
            <p className="subtitle home-brand-sub">{t('home.tagline')}</p>
        </div>
    );
}
