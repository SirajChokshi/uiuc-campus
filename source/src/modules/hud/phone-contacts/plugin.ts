import './contacts.css';
import { plugin } from '../phone-os/plugin.ts';
import { contactsApp } from './app.ts';

export default plugin({ install: ({ os }) => contactsApp(os) });
