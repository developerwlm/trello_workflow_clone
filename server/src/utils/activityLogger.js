import Activity from '../models/Activity.js';

export async function logActivity({ board, card = null, actor, type, message, meta = {} }) {
  return Activity.create({
    board,
    card,
    actor,
    type,
    message,
    meta,
  });
}

export default logActivity;
