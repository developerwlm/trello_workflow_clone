import mongoose from 'mongoose';

export const AUTOMATION_CATEGORIES = [
  'rule',
  'scheduled',
  'due_date',
  'card_button',
  'board_button',
];

export const AUTOMATION_TRIGGER_EVENTS = [
  'card_created_in_list',
  'card_moved_to_list',
  'card_added_to_member',
  'scheduled_daily',
  'scheduled_weekly',
  'due_date_moment',
  'due_date_before',
  'due_date_after',
  'card_button_click',
  'board_button_click',
];

export const AUTOMATION_ACTION_TYPES = [
  'add_label',
  'assign_member',
  'set_due_date_days',
  'mark_due_complete',
  'remove_due_date',
  'remove_all_members',
  'add_checklist',
  'post_comment',
  'move_card',
  'notify_members',
  'sort_list',
  'archive_list_cards',
  'move_list_cards',
  'create_card_in_list',
];

const automationActionSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: AUTOMATION_ACTION_TYPES,
      required: true,
    },
    payload: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  { _id: false }
);

const automationRuleSchema = new mongoose.Schema(
  {
    board: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Board',
      required: true,
      index: true,
    },
    category: {
      type: String,
      enum: AUTOMATION_CATEGORIES,
      default: 'rule',
    },
    name: {
      type: String,
      required: [true, 'Rule name is required'],
      trim: true,
      minlength: 1,
      maxlength: 140,
    },
    enabled: {
      type: Boolean,
      default: true,
    },
    trigger: {
      event: {
        type: String,
        enum: AUTOMATION_TRIGGER_EVENTS,
        required: true,
      },
      listName: {
        type: String,
        default: '',
        trim: true,
        maxlength: 120,
      },
      schedule: {
        type: mongoose.Schema.Types.Mixed,
        default: {},
      },
    },
    actions: {
      type: [automationActionSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length >= 1 && arr.length <= 10,
        message: 'Rule must include between 1 and 10 actions',
      },
    },
    runCount: {
      type: Number,
      default: 0,
    },
    lastRunAt: {
      type: Date,
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

automationRuleSchema.index({ board: 1, enabled: 1, 'trigger.event': 1 });

const AutomationRule = mongoose.model('AutomationRule', automationRuleSchema);

export default AutomationRule;
