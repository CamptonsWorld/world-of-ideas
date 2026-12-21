import { ideaCoverSrc } from '../data/ideaCovers';

// Category pictures, the same ones the idea card falls back to.
const IMAGES = {
    invention: 'https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=600&q=80', // Tech/Lab
    education: 'https://images.unsplash.com/photo-1503676260728-1c00da094a0b?auto=format&fit=crop&w=600&q=80', // School/Learning
    ecology: '/covers/category-ecology.jpg', // Forest/Nature
    health: 'https://images.unsplash.com/photo-1505751172876-fa1923c5c528?auto=format&fit=crop&w=600&q=80', // Health/Medical
    infrastructure: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=600&q=80', // City/Buildings
    policy: 'https://images.unsplash.com/photo-1589829085413-56de8ae18c73?auto=format&fit=crop&w=600&q=80', // Gavel/Law
    business: 'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=600&q=80', // Graph/Office
    entertainment: 'https://images.unsplash.com/photo-1598899134739-24c46f58b8c0?auto=format&fit=crop&w=600&q=80', // Cinema/Movie
    spiritual: '/covers/category-spiritual.jpg', // Stars/Sky
    arts: 'https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=600&q=80', // Art/Paint
    philosophy: 'https://images.unsplash.com/photo-1505664194779-8beaceb93744?auto=format&fit=crop&w=600&q=80', // Statue
    apps: 'https://images.unsplash.com/photo-1551650975-87deedd944c3?auto=format&fit=crop&w=600&q=80', // Mobile/Code
    philanthropy: 'https://images.unsplash.com/photo-1593113598332-cd288d649433?auto=format&fit=crop&w=600&q=80', // Hands/Help
    offgrid: 'https://images.unsplash.com/photo-1444858291040-58f756a3bdd6?auto=format&fit=crop&w=600&q=80', // Cabin/Nature
    gaming: 'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=600&q=80', // Controller
    default: 'https://images.unsplash.com/photo-1518531933037-91b2f5f229cc?auto=format&fit=crop&w=600&q=80' // General/Abstract
};

// Order: the idea's own picture, then its own cover photo (example and starter
// ideas, src/data/ideaCovers.js), then the category picture.
export const categoryImage = (idea) => idea?.titleImage || idea?.title_image || idea?.thumbnail || idea?.thumbnail_url
    || ideaCoverSrc(idea) || IMAGES[(idea?.type || 'default').toLowerCase()] || IMAGES.default;
