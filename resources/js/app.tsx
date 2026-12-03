import '../css/app.css';
import { createInertiaApp } from '@inertiajs/react';
import { configureEcho } from '@laravel/echo-react';

// Live painting: every board listens to its round's public channel on Reverb.
configureEcho({
    broadcaster: 'reverb',
    namespace: false,
});

void createInertiaApp({
    serverHead: true,
    progress: {
        color: '#F53003',
    },
});
