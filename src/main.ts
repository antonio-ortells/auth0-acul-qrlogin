import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';
import { AppModule } from './app/app.module';
import 'zone.js';

// --- Dynamic Root Creation Function ---
function initializeAngularRoot() {
  // Check if the root element exists. If not, create and append it to the body.
  if (!document.querySelector('app-root')) {
    const root = document.createElement('app-root');
    document.body.appendChild(root);
  }

  // Now that the element is guaranteed to be in the DOM, bootstrap the application
  platformBrowserDynamic().bootstrapModule(AppModule, {
    ngZoneEventCoalescing: true,
  })
    .catch(err => console.error(err));
}

// --- FIX: Wait for the DOM to be fully loaded ---
// This ensures 'document.body' is not null when appendChild is called.
document.addEventListener('DOMContentLoaded', initializeAngularRoot);
