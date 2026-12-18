import './styles.css';
import { EditorApp } from './editor-app';

const app = document.querySelector<HTMLDivElement>('#app');

if (app) {
  new EditorApp(app).start();
}
