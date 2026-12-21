import { iniciarServidor } from '@talkia/shared/http';
import { crearMotor } from './motor.js';

iniciarServidor({ nombre: 'server-simple', puerto: 3001, crearMotor });
