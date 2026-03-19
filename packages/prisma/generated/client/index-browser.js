
Object.defineProperty(exports, "__esModule", { value: true });

const {
  Decimal,
  objectEnumValues,
  makeStrictEnum,
  Public,
  getRuntime,
  skip
} = require('./runtime/index-browser.js')


const Prisma = {}

exports.Prisma = Prisma
exports.$Enums = {}

/**
 * Prisma Client JS version: 5.22.0
 * Query Engine version: 605197351a3c8bdd595af2d2a9bc3025bca48ea2
 */
Prisma.prismaVersion = {
  client: "5.22.0",
  engine: "605197351a3c8bdd595af2d2a9bc3025bca48ea2"
}

Prisma.PrismaClientKnownRequestError = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`PrismaClientKnownRequestError is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)};
Prisma.PrismaClientUnknownRequestError = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`PrismaClientUnknownRequestError is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.PrismaClientRustPanicError = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`PrismaClientRustPanicError is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.PrismaClientInitializationError = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`PrismaClientInitializationError is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.PrismaClientValidationError = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`PrismaClientValidationError is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.NotFoundError = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`NotFoundError is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.Decimal = Decimal

/**
 * Re-export of sql-template-tag
 */
Prisma.sql = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`sqltag is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.empty = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`empty is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.join = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`join is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.raw = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`raw is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.validator = Public.validator

/**
* Extensions
*/
Prisma.getExtensionContext = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`Extensions.getExtensionContext is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}
Prisma.defineExtension = () => {
  const runtimeName = getRuntime().prettyName;
  throw new Error(`Extensions.defineExtension is unable to run in this browser environment, or has been bundled for the browser (running in ${runtimeName}).
In case this error is unexpected for you, please report it in https://pris.ly/prisma-prisma-bug-report`,
)}

/**
 * Shorthand utilities for JSON filtering
 */
Prisma.DbNull = objectEnumValues.instances.DbNull
Prisma.JsonNull = objectEnumValues.instances.JsonNull
Prisma.AnyNull = objectEnumValues.instances.AnyNull

Prisma.NullTypes = {
  DbNull: objectEnumValues.classes.DbNull,
  JsonNull: objectEnumValues.classes.JsonNull,
  AnyNull: objectEnumValues.classes.AnyNull
}



/**
 * Enums
 */

exports.Prisma.TransactionIsolationLevel = makeStrictEnum({
  ReadUncommitted: 'ReadUncommitted',
  ReadCommitted: 'ReadCommitted',
  RepeatableRead: 'RepeatableRead',
  Serializable: 'Serializable'
});

exports.Prisma.OrganizationScalarFieldEnum = {
  id: 'id',
  name: 'name',
  slug: 'slug',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.PropertyScalarFieldEnum = {
  id: 'id',
  organizationId: 'organizationId',
  name: 'name',
  timezone: 'timezone',
  currency: 'currency',
  status: 'status',
  createdAt: 'createdAt'
};

exports.Prisma.PropertySettingScalarFieldEnum = {
  propertyId: 'propertyId',
  checkinTime: 'checkinTime',
  checkoutTime: 'checkoutTime',
  nightAuditTime: 'nightAuditTime',
  autoAssignRooms: 'autoAssignRooms',
  allowOverbookingPct: 'allowOverbookingPct',
  taxInclusivePricing: 'taxInclusivePricing'
};

exports.Prisma.BusinessDateControlScalarFieldEnum = {
  propertyId: 'propertyId',
  currentBusinessDate: 'currentBusinessDate',
  auditStatus: 'auditStatus',
  isLocked: 'isLocked',
  openedAt: 'openedAt',
  closedAt: 'closedAt',
  openedByUserId: 'openedByUserId',
  closedByUserId: 'closedByUserId',
  lastAuditRunId: 'lastAuditRunId',
  lastAuditRun: 'lastAuditRun',
  notes: 'notes'
};

exports.Prisma.TaxConfigurationScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  name: 'name',
  rate: 'rate'
};

exports.Prisma.CurrencyScalarFieldEnum = {
  code: 'code',
  name: 'name'
};

exports.Prisma.DocumentSequenceScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  type: 'type',
  prefix: 'prefix',
  lastNumber: 'lastNumber'
};

exports.Prisma.UserScalarFieldEnum = {
  id: 'id',
  email: 'email',
  passwordHash: 'passwordHash',
  twoFactorSecret: 'twoFactorSecret',
  is2faEnabled: 'is2faEnabled',
  status: 'status',
  createdAt: 'createdAt'
};

exports.Prisma.OrganizationUserScalarFieldEnum = {
  id: 'id',
  organizationId: 'organizationId',
  userId: 'userId'
};

exports.Prisma.RoleScalarFieldEnum = {
  id: 'id',
  name: 'name',
  isSystem: 'isSystem',
  organizationId: 'organizationId'
};

exports.Prisma.PermissionScalarFieldEnum = {
  key: 'key',
  description: 'description'
};

exports.Prisma.RolePermissionScalarFieldEnum = {
  roleId: 'roleId',
  permissionKey: 'permissionKey'
};

exports.Prisma.UserPropertyAccessScalarFieldEnum = {
  userId: 'userId',
  propertyId: 'propertyId',
  roleId: 'roleId'
};

exports.Prisma.SessionScalarFieldEnum = {
  id: 'id',
  userId: 'userId',
  refreshToken: 'refreshToken',
  expiresAt: 'expiresAt',
  userAgent: 'userAgent',
  ipAddress: 'ipAddress'
};

exports.Prisma.MfaSettingScalarFieldEnum = {
  userId: 'userId',
  recoveryCodes: 'recoveryCodes',
  isEnabled: 'isEnabled'
};

exports.Prisma.AuditLogScalarFieldEnum = {
  id: 'id',
  actorId: 'actorId',
  propertyId: 'propertyId',
  action: 'action',
  entityType: 'entityType',
  entityId: 'entityId',
  before: 'before',
  after: 'after',
  reason: 'reason',
  source: 'source',
  ipAddress: 'ipAddress',
  createdAt: 'createdAt'
};

exports.Prisma.DomainEventScalarFieldEnum = {
  id: 'id',
  eventName: 'eventName',
  payload: 'payload',
  correlationId: 'correlationId',
  occuredAt: 'occuredAt'
};

exports.Prisma.BackgroundJobLogScalarFieldEnum = {
  id: 'id',
  jobId: 'jobId',
  jobName: 'jobName',
  queueName: 'queueName',
  status: 'status',
  attempts: 'attempts',
  error: 'error',
  startedAt: 'startedAt',
  finishedAt: 'finishedAt'
};

exports.Prisma.GuestProfileScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  firstName: 'firstName',
  lastName: 'lastName',
  email: 'email',
  phone: 'phone',
  dateOfBirth: 'dateOfBirth',
  languageCode: 'languageCode',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.GuestContactScalarFieldEnum = {
  id: 'id',
  guestId: 'guestId',
  type: 'type',
  value: 'value',
  isPrimary: 'isPrimary'
};

exports.Prisma.GuestDocumentScalarFieldEnum = {
  id: 'id',
  guestId: 'guestId',
  documentType: 'documentType',
  documentNumber: 'documentNumber',
  issuingCountry: 'issuingCountry',
  expiryDate: 'expiryDate'
};

exports.Prisma.GuestPreferenceScalarFieldEnum = {
  id: 'id',
  guestId: 'guestId',
  key: 'key',
  value: 'value'
};

exports.Prisma.GuestNoteScalarFieldEnum = {
  id: 'id',
  guestId: 'guestId',
  propertyId: 'propertyId',
  createdByUserId: 'createdByUserId',
  content: 'content',
  isInternal: 'isInternal',
  createdAt: 'createdAt'
};

exports.Prisma.GuestBlacklistScalarFieldEnum = {
  guestId: 'guestId',
  propertyId: 'propertyId',
  reason: 'reason',
  effectiveFrom: 'effectiveFrom',
  effectiveTo: 'effectiveTo',
  createdAt: 'createdAt'
};

exports.Prisma.CompanyAccountScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  name: 'name',
  billingAddress: 'billingAddress',
  taxId: 'taxId',
  status: 'status',
  createdAt: 'createdAt'
};

exports.Prisma.TravelAgentScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  name: 'name',
  iataNumber: 'iataNumber',
  commissionPct: 'commissionPct',
  status: 'status',
  createdAt: 'createdAt'
};

exports.Prisma.RoomTypeScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  code: 'code',
  name: 'name',
  description: 'description',
  baseOccupancy: 'baseOccupancy',
  maxOccupancy: 'maxOccupancy',
  maxAdults: 'maxAdults',
  maxChildren: 'maxChildren',
  baseRate: 'baseRate',
  extraAdultRate: 'extraAdultRate',
  extraChildRate: 'extraChildRate',
  isActive: 'isActive',
  sortOrder: 'sortOrder',
  createdAt: 'createdAt'
};

exports.Prisma.RoomScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  roomTypeId: 'roomTypeId',
  number: 'number',
  floor: 'floor',
  zone: 'zone',
  wing: 'wing',
  features: 'features',
  notes: 'notes',
  status: 'status',
  isActive: 'isActive',
  createdAt: 'createdAt'
};

exports.Prisma.RoomBlockScalarFieldEnum = {
  id: 'id',
  roomId: 'roomId',
  startDate: 'startDate',
  endDate: 'endDate',
  blockType: 'blockType',
  reason: 'reason',
  notes: 'notes',
  expectedReturn: 'expectedReturn',
  isActive: 'isActive',
  createdByUserId: 'createdByUserId',
  createdAt: 'createdAt'
};

exports.Prisma.RoomAssignmentScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  reservationRoomId: 'reservationRoomId',
  roomId: 'roomId',
  status: 'status',
  assignedAt: 'assignedAt',
  assignedByUserId: 'assignedByUserId',
  releasedAt: 'releasedAt',
  releaseReason: 'releaseReason',
  isCurrentAssignment: 'isCurrentAssignment'
};

exports.Prisma.RoomMoveScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  reservationRoomId: 'reservationRoomId',
  fromRoomId: 'fromRoomId',
  toRoomId: 'toRoomId',
  reason: 'reason',
  wasCheckedIn: 'wasCheckedIn',
  rateImpactReview: 'rateImpactReview',
  movedByUserId: 'movedByUserId',
  movedAt: 'movedAt'
};

exports.Prisma.InventoryBlockScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  roomTypeId: 'roomTypeId',
  blockType: 'blockType',
  name: 'name',
  startDate: 'startDate',
  endDate: 'endDate',
  quantity: 'quantity',
  reason: 'reason',
  notes: 'notes',
  isActive: 'isActive',
  createdByUserId: 'createdByUserId',
  createdAt: 'createdAt'
};

exports.Prisma.InventoryStrategyScalarFieldEnum = {
  propertyId: 'propertyId',
  roomAssignmentRequiredAtCheckin: 'roomAssignmentRequiredAtCheckin',
  autoAssignOnCheckin: 'autoAssignOnCheckin',
  allowPreAssignment: 'allowPreAssignment',
  allowRoomMovesAfterCheckin: 'allowRoomMovesAfterCheckin',
  housekeepingEnforcement: 'housekeepingEnforcement',
  overbookingMode: 'overbookingMode',
  overbookingBuffer: 'overbookingBuffer',
  overbookingBufferPct: 'overbookingBufferPct',
  tentativeConsumesInventory: 'tentativeConsumesInventory',
  holdConsumesInventory: 'holdConsumesInventory',
  updatedAt: 'updatedAt'
};

exports.Prisma.RatePlanScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  code: 'code',
  name: 'name',
  description: 'description',
  mealPlan: 'mealPlan',
  isActive: 'isActive',
  isChannelPublishable: 'isChannelPublishable',
  cancellationPolicy: 'cancellationPolicy',
  derivedFromPlanId: 'derivedFromPlanId',
  derivedAdjustmentPct: 'derivedAdjustmentPct',
  derivedAdjustmentAbs: 'derivedAdjustmentAbs',
  createdAt: 'createdAt'
};

exports.Prisma.RatePlanRateScalarFieldEnum = {
  id: 'id',
  ratePlanId: 'ratePlanId',
  roomTypeId: 'roomTypeId',
  amount: 'amount',
  currency: 'currency'
};

exports.Prisma.RateOverrideScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  ratePlanId: 'ratePlanId',
  roomTypeId: 'roomTypeId',
  date: 'date',
  amount: 'amount',
  reason: 'reason',
  createdAt: 'createdAt'
};

exports.Prisma.RestrictionScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  ratePlanId: 'ratePlanId',
  roomTypeId: 'roomTypeId',
  date: 'date',
  stopSell: 'stopSell',
  closedToArrival: 'closedToArrival',
  closedToDeparture: 'closedToDeparture',
  minLos: 'minLos',
  maxLos: 'maxLos',
  createdAt: 'createdAt'
};

exports.Prisma.ReservationScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  guestProfileId: 'guestProfileId',
  confirmationNumber: 'confirmationNumber',
  status: 'status',
  arrivalDate: 'arrivalDate',
  departureDate: 'departureDate',
  bookedAt: 'bookedAt',
  source: 'source',
  channelId: 'channelId',
  externalReference: 'externalReference'
};

exports.Prisma.ReservationRoomScalarFieldEnum = {
  id: 'id',
  reservationId: 'reservationId',
  roomTypeId: 'roomTypeId',
  roomId: 'roomId',
  adults: 'adults',
  children: 'children',
  totalAmount: 'totalAmount',
  currency: 'currency'
};

exports.Prisma.ReservationDailyRateScalarFieldEnum = {
  id: 'id',
  reservationRoomId: 'reservationRoomId',
  date: 'date',
  rateAmount: 'rateAmount',
  ratePlanId: 'ratePlanId'
};

exports.Prisma.ReservationGuestScalarFieldEnum = {
  id: 'id',
  reservationId: 'reservationId',
  guestProfileId: 'guestProfileId',
  role: 'role'
};

exports.Prisma.ReservationStatusHistoryScalarFieldEnum = {
  id: 'id',
  reservationId: 'reservationId',
  fromStatus: 'fromStatus',
  toStatus: 'toStatus',
  changedAt: 'changedAt',
  changedByUserId: 'changedByUserId',
  reason: 'reason'
};

exports.Prisma.ReservationSourceMetadataScalarFieldEnum = {
  reservationId: 'reservationId',
  raw: 'raw'
};

exports.Prisma.ReservationNoteScalarFieldEnum = {
  id: 'id',
  reservationId: 'reservationId',
  propertyId: 'propertyId',
  createdByUserId: 'createdByUserId',
  content: 'content',
  isInternal: 'isInternal',
  createdAt: 'createdAt'
};

exports.Prisma.SpecialRequestScalarFieldEnum = {
  id: 'id',
  reservationId: 'reservationId',
  code: 'code',
  description: 'description'
};

exports.Prisma.StayRecordScalarFieldEnum = {
  id: 'id',
  reservationId: 'reservationId',
  roomId: 'roomId',
  status: 'status',
  checkedInAt: 'checkedInAt',
  checkedOutAt: 'checkedOutAt'
};

exports.Prisma.FolioScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  reservationId: 'reservationId',
  status: 'status',
  balance: 'balance',
  createdAt: 'createdAt'
};

exports.Prisma.FolioWindowScalarFieldEnum = {
  id: 'id',
  folioId: 'folioId',
  name: 'name'
};

exports.Prisma.FolioPostingScalarFieldEnum = {
  id: 'id',
  folioId: 'folioId',
  windowId: 'windowId',
  type: 'type',
  code: 'code',
  amount: 'amount',
  reference: 'reference',
  isVoid: 'isVoid',
  voidedById: 'voidedById',
  postedAt: 'postedAt',
  businessDate: 'businessDate',
  parentPostingId: 'parentPostingId'
};

exports.Prisma.PaymentMethodScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  code: 'code',
  name: 'name',
  isActive: 'isActive'
};

exports.Prisma.PaymentScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  folioId: 'folioId',
  paymentMethodId: 'paymentMethodId',
  amount: 'amount',
  currency: 'currency',
  status: 'status',
  reference: 'reference',
  createdAt: 'createdAt'
};

exports.Prisma.RefundScalarFieldEnum = {
  id: 'id',
  paymentId: 'paymentId',
  amount: 'amount',
  createdAt: 'createdAt'
};

exports.Prisma.InvoiceScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  folioId: 'folioId',
  number: 'number',
  status: 'status',
  issuedAt: 'issuedAt'
};

exports.Prisma.InvoiceLineScalarFieldEnum = {
  id: 'id',
  invoiceId: 'invoiceId',
  description: 'description',
  amount: 'amount'
};

exports.Prisma.TaxLineScalarFieldEnum = {
  id: 'id',
  invoiceId: 'invoiceId',
  name: 'name',
  amount: 'amount'
};

exports.Prisma.CashierShiftScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  userId: 'userId',
  openedAt: 'openedAt',
  closedAt: 'closedAt'
};

exports.Prisma.CashierEventScalarFieldEnum = {
  id: 'id',
  shiftId: 'shiftId',
  type: 'type',
  amount: 'amount',
  createdAt: 'createdAt'
};

exports.Prisma.NightAuditRunScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  businessDate: 'businessDate',
  status: 'status',
  startedAt: 'startedAt',
  finishedAt: 'finishedAt',
  startedByUserId: 'startedByUserId',
  completedByUserId: 'completedByUserId',
  roomPostings: 'roomPostings',
  packagePostings: 'packagePostings',
  taxPostings: 'taxPostings',
  noShowsMarked: 'noShowsMarked',
  totalRoomRevenue: 'totalRoomRevenue',
  totalPackageRevenue: 'totalPackageRevenue',
  totalTaxAmount: 'totalTaxAmount',
  totalCharges: 'totalCharges',
  reservationsProcessed: 'reservationsProcessed',
  reservationsSkipped: 'reservationsSkipped',
  foliosUpdated: 'foliosUpdated',
  blockingCount: 'blockingCount',
  warningCount: 'warningCount',
  infoCount: 'infoCount',
  errorMessage: 'errorMessage',
  retryOfRunId: 'retryOfRunId',
  summaryJson: 'summaryJson'
};

exports.Prisma.NightAuditRunWarningScalarFieldEnum = {
  id: 'id',
  runId: 'runId',
  type: 'type',
  entityId: 'entityId',
  message: 'message'
};

exports.Prisma.NightAuditValidationItemScalarFieldEnum = {
  id: 'id',
  runId: 'runId',
  severity: 'severity',
  category: 'category',
  entityType: 'entityType',
  entityId: 'entityId',
  message: 'message',
  status: 'status',
  acknowledgedBy: 'acknowledgedBy',
  acknowledgedAt: 'acknowledgedAt',
  overrideReason: 'overrideReason',
  createdAt: 'createdAt'
};

exports.Prisma.NightAuditPostingLinkScalarFieldEnum = {
  id: 'id',
  runId: 'runId',
  reservationId: 'reservationId',
  folioId: 'folioId',
  postingId: 'postingId',
  postingType: 'postingType',
  amount: 'amount',
  businessDate: 'businessDate',
  createdAt: 'createdAt'
};

exports.Prisma.NightAuditStepLogScalarFieldEnum = {
  id: 'id',
  runId: 'runId',
  stepName: 'stepName',
  status: 'status',
  startedAt: 'startedAt',
  completedAt: 'completedAt',
  details: 'details',
  error: 'error'
};

exports.Prisma.NightAuditStrategyScalarFieldEnum = {
  propertyId: 'propertyId',
  autoPostRoomCharges: 'autoPostRoomCharges',
  autoPostPackageCharges: 'autoPostPackageCharges',
  requireZeroBlockingItems: 'requireZeroBlockingItems',
  allowWarningOnlyCompletion: 'allowWarningOnlyCompletion',
  requireRoomAssignment: 'requireRoomAssignment',
  blockOnUnresolvedConflicts: 'blockOnUnresolvedConflicts',
  autoRollForward: 'autoRollForward',
  autoRunEnabled: 'autoRunEnabled',
  checkoutCutoffHour: 'checkoutCutoffHour',
  postNoShowFee: 'postNoShowFee',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.ChannelScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  channelCode: 'channelCode',
  name: 'name',
  status: 'status',
  credentialsEncrypted: 'credentialsEncrypted',
  externalPropertyId: 'externalPropertyId',
  webhookSecret: 'webhookSecret',
  syncEnabled: 'syncEnabled',
  lastSyncAt: 'lastSyncAt',
  lastSuccessfulSyncAt: 'lastSuccessfulSyncAt',
  lastFailedSyncAt: 'lastFailedSyncAt',
  lastFailedSyncError: 'lastFailedSyncError',
  healthStatus: 'healthStatus',
  validationStatus: 'validationStatus',
  notes: 'notes',
  warnings: 'warnings',
  pullCursorTimestamp: 'pullCursorTimestamp',
  taxInclusiveRates: 'taxInclusiveRates',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.ChannelRoomMappingScalarFieldEnum = {
  id: 'id',
  channelId: 'channelId',
  roomTypeId: 'roomTypeId',
  externalRoomId: 'externalRoomId',
  externalRoomName: 'externalRoomName',
  pushAri: 'pushAri',
  isActive: 'isActive',
  validationStatus: 'validationStatus',
  notes: 'notes',
  lastVerifiedAt: 'lastVerifiedAt',
  createdAt: 'createdAt'
};

exports.Prisma.ChannelRatePlanMappingScalarFieldEnum = {
  id: 'id',
  channelId: 'channelId',
  ratePlanId: 'ratePlanId',
  externalRatePlanId: 'externalRatePlanId',
  externalRatePlanName: 'externalRatePlanName',
  pushAri: 'pushAri',
  isActive: 'isActive',
  taxInclusive: 'taxInclusive',
  validationStatus: 'validationStatus',
  notes: 'notes',
  lastVerifiedAt: 'lastVerifiedAt',
  createdAt: 'createdAt'
};

exports.Prisma.ChannelSyncLogScalarFieldEnum = {
  id: 'id',
  channelId: 'channelId',
  direction: 'direction',
  syncType: 'syncType',
  status: 'status',
  payload: 'payload',
  responseData: 'responseData',
  errorMessage: 'errorMessage',
  attempts: 'attempts',
  startedAt: 'startedAt',
  completedAt: 'completedAt',
  createdAt: 'createdAt'
};

exports.Prisma.ChannelRawPayloadScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  channelId: 'channelId',
  channelCode: 'channelCode',
  externalBookingId: 'externalBookingId',
  rawPayload: 'rawPayload',
  status: 'status',
  errorMessage: 'errorMessage',
  reservationId: 'reservationId',
  processedAt: 'processedAt',
  createdAt: 'createdAt'
};

exports.Prisma.ChannelReservationLinkScalarFieldEnum = {
  id: 'id',
  channelId: 'channelId',
  reservationId: 'reservationId',
  externalReservationId: 'externalReservationId',
  channelCode: 'channelCode',
  externalStatus: 'externalStatus',
  lastExternalPayload: 'lastExternalPayload',
  lastSyncedAt: 'lastSyncedAt',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.ChannelConflictScalarFieldEnum = {
  id: 'id',
  channelId: 'channelId',
  propertyId: 'propertyId',
  conflictType: 'conflictType',
  status: 'status',
  entityType: 'entityType',
  entityId: 'entityId',
  externalRef: 'externalRef',
  description: 'description',
  details: 'details',
  resolution: 'resolution',
  resolvedByUserId: 'resolvedByUserId',
  resolvedAt: 'resolvedAt',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.ChannelEventScalarFieldEnum = {
  id: 'id',
  channelId: 'channelId',
  propertyId: 'propertyId',
  eventType: 'eventType',
  direction: 'direction',
  idempotencyKey: 'idempotencyKey',
  externalRef: 'externalRef',
  requestPayload: 'requestPayload',
  responsePayload: 'responsePayload',
  status: 'status',
  errorMessage: 'errorMessage',
  attemptNumber: 'attemptNumber',
  syncLogId: 'syncLogId',
  processedAt: 'processedAt',
  createdAt: 'createdAt'
};

exports.Prisma.HousekeepingTaskScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  roomId: 'roomId',
  businessDate: 'businessDate',
  taskType: 'taskType',
  status: 'status',
  priority: 'priority',
  assigneeUserId: 'assigneeUserId',
  teamId: 'teamId',
  sourceTrigger: 'sourceTrigger',
  sourceEntityId: 'sourceEntityId',
  notes: 'notes',
  internalComments: 'internalComments',
  isGuestFacing: 'isGuestFacing',
  scheduledDate: 'scheduledDate',
  requestedAt: 'requestedAt',
  assignedAt: 'assignedAt',
  startedAt: 'startedAt',
  completedAt: 'completedAt',
  inspectedAt: 'inspectedAt',
  inspectedByUserId: 'inspectedByUserId',
  inspectionNotes: 'inspectionNotes',
  inspectionPassed: 'inspectionPassed',
  createdByUserId: 'createdByUserId',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.HousekeepingTaskCommentScalarFieldEnum = {
  id: 'id',
  taskId: 'taskId',
  userId: 'userId',
  content: 'content',
  createdAt: 'createdAt'
};

exports.Prisma.HousekeepingStrategyScalarFieldEnum = {
  propertyId: 'propertyId',
  inspectionRequiredBeforeReady: 'inspectionRequiredBeforeReady',
  autoGenerateDepartureClean: 'autoGenerateDepartureClean',
  autoGenerateStayoverTasks: 'autoGenerateStayoverTasks',
  autoGeneratePostMaintenanceClean: 'autoGeneratePostMaintenanceClean',
  allowCheckinCleanNotInspected: 'allowCheckinCleanNotInspected',
  allowCheckinDirtyWithOverride: 'allowCheckinDirtyWithOverride',
  dndSkipsCleaning: 'dndSkipsCleaning',
  sleepOutMarksDirty: 'sleepOutMarksDirty',
  stayoverCleaningFrequencyDays: 'stayoverCleaningFrequencyDays',
  linenReplacementFrequencyDays: 'linenReplacementFrequencyDays',
  maintenanceAutoBlockMode: 'maintenanceAutoBlockMode',
  maintenanceRequiresVerification: 'maintenanceRequiresVerification',
  turndownEnabled: 'turndownEnabled',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.MaintenanceTicketScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  roomId: 'roomId',
  areaDescription: 'areaDescription',
  category: 'category',
  severity: 'severity',
  status: 'status',
  issueDescription: 'issueDescription',
  resolutionNotes: 'resolutionNotes',
  reportedByUserId: 'reportedByUserId',
  assignedToUserId: 'assignedToUserId',
  openedAt: 'openedAt',
  acknowledgedAt: 'acknowledgedAt',
  startedAt: 'startedAt',
  resolvedAt: 'resolvedAt',
  verifiedAt: 'verifiedAt',
  closedAt: 'closedAt',
  estimatedDowntimeHrs: 'estimatedDowntimeHrs',
  actualDowntimeHrs: 'actualDowntimeHrs',
  requiresRoomBlock: 'requiresRoomBlock',
  roomBlockId: 'roomBlockId',
  followUpTaskId: 'followUpTaskId',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.MaintenanceTicketCommentScalarFieldEnum = {
  id: 'id',
  ticketId: 'ticketId',
  userId: 'userId',
  content: 'content',
  createdAt: 'createdAt'
};

exports.Prisma.LostFoundItemScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  roomId: 'roomId',
  reservationId: 'reservationId',
  description: 'description',
  dateFound: 'dateFound',
  foundByUserId: 'foundByUserId',
  storageLocation: 'storageLocation',
  status: 'status',
  claimNotes: 'claimNotes',
  claimedAt: 'claimedAt',
  claimedByName: 'claimedByName',
  linkedTaskId: 'linkedTaskId',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.RoomStatusHistoryScalarFieldEnum = {
  id: 'id',
  roomId: 'roomId',
  propertyId: 'propertyId',
  fromStatus: 'fromStatus',
  toStatus: 'toStatus',
  reason: 'reason',
  changedByUserId: 'changedByUserId',
  changedAt: 'changedAt'
};

exports.Prisma.NotificationLogScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  channel: 'channel',
  templateKey: 'templateKey',
  recipientEmail: 'recipientEmail',
  recipientPhone: 'recipientPhone',
  subject: 'subject',
  body: 'body',
  context: 'context',
  status: 'status',
  errorMessage: 'errorMessage',
  reservationId: 'reservationId',
  triggeredBy: 'triggeredBy',
  sentAt: 'sentAt',
  createdByUserId: 'createdByUserId',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.SeasonalOverrideScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  name: 'name',
  startDate: 'startDate',
  endDate: 'endDate',
  ratePlanId: 'ratePlanId',
  roomTypeId: 'roomTypeId',
  priority: 'priority',
  overrideType: 'overrideType',
  value: 'value',
  isActive: 'isActive',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.LosRuleScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  ratePlanId: 'ratePlanId',
  minNights: 'minNights',
  maxNights: 'maxNights',
  discountType: 'discountType',
  value: 'value',
  isActive: 'isActive',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.OccupancyRuleScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  roomTypeId: 'roomTypeId',
  thresholdPct: 'thresholdPct',
  adjustmentPct: 'adjustmentPct',
  isActive: 'isActive',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.RatePackageScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  code: 'code',
  name: 'name',
  description: 'description',
  calcMode: 'calcMode',
  amount: 'amount',
  isActive: 'isActive',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.RateStrategyScalarFieldEnum = {
  propertyId: 'propertyId',
  seasonalOverridesEnabled: 'seasonalOverridesEnabled',
  losPricingEnabled: 'losPricingEnabled',
  occupancyPricingEnabled: 'occupancyPricingEnabled',
  packagePricingEnabled: 'packagePricingEnabled',
  derivedRatePlansEnabled: 'derivedRatePlansEnabled',
  updatedAt: 'updatedAt'
};

exports.Prisma.TaxRuleScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  code: 'code',
  name: 'name',
  calcMode: 'calcMode',
  rate: 'rate',
  fixedAmount: 'fixedAmount',
  priority: 'priority',
  isCompound: 'isCompound',
  isActive: 'isActive',
  effectiveFrom: 'effectiveFrom',
  effectiveTo: 'effectiveTo',
  appliesToCodes: 'appliesToCodes',
  excludesCodes: 'excludesCodes',
  roomTypeId: 'roomTypeId',
  ratePlanId: 'ratePlanId',
  minBase: 'minBase',
  maxBase: 'maxBase',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.TaxBracketScalarFieldEnum = {
  id: 'id',
  taxRuleId: 'taxRuleId',
  minAmount: 'minAmount',
  maxAmount: 'maxAmount',
  rate: 'rate',
  createdAt: 'createdAt'
};

exports.Prisma.TaxStrategyScalarFieldEnum = {
  propertyId: 'propertyId',
  taxEngineEnabled: 'taxEngineEnabled',
  defaultPricingMode: 'defaultPricingMode',
  roomRevenueTaxable: 'roomRevenueTaxable',
  packagesTaxable: 'packagesTaxable',
  servicesTaxable: 'servicesTaxable',
  roundingMode: 'roundingMode',
  currencyPrecision: 'currencyPrecision',
  autoPostTaxToFolio: 'autoPostTaxToFolio',
  taxExemptionEnabled: 'taxExemptionEnabled',
  updatedAt: 'updatedAt'
};

exports.Prisma.TaxExemptionScalarFieldEnum = {
  id: 'id',
  propertyId: 'propertyId',
  exemptionType: 'exemptionType',
  entityType: 'entityType',
  entityId: 'entityId',
  reason: 'reason',
  certificateRef: 'certificateRef',
  validFrom: 'validFrom',
  validTo: 'validTo',
  notes: 'notes',
  isActive: 'isActive',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

exports.Prisma.SortOrder = {
  asc: 'asc',
  desc: 'desc'
};

exports.Prisma.JsonNullValueInput = {
  JsonNull: Prisma.JsonNull
};

exports.Prisma.NullableJsonNullValueInput = {
  DbNull: Prisma.DbNull,
  JsonNull: Prisma.JsonNull
};

exports.Prisma.QueryMode = {
  default: 'default',
  insensitive: 'insensitive'
};

exports.Prisma.NullsOrder = {
  first: 'first',
  last: 'last'
};

exports.Prisma.JsonNullValueFilter = {
  DbNull: Prisma.DbNull,
  JsonNull: Prisma.JsonNull,
  AnyNull: Prisma.AnyNull
};
exports.PropertyStatus = exports.$Enums.PropertyStatus = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
  ONBOARDING: 'ONBOARDING'
};

exports.UserStatus = exports.$Enums.UserStatus = {
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  PENDING: 'PENDING'
};

exports.JobStatus = exports.$Enums.JobStatus = {
  QUEUED: 'QUEUED',
  PROCESSING: 'PROCESSING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
  DEAD_LETTER: 'DEAD_LETTER'
};

exports.GuestContactType = exports.$Enums.GuestContactType = {
  email: 'email',
  phone: 'phone',
  address: 'address'
};

exports.RoomStatus = exports.$Enums.RoomStatus = {
  clean: 'clean',
  dirty: 'dirty',
  inspected: 'inspected',
  pickup: 'pickup',
  out_of_service: 'out_of_service',
  out_of_order: 'out_of_order',
  do_not_disturb: 'do_not_disturb',
  sleep_out: 'sleep_out'
};

exports.BlockType = exports.$Enums.BlockType = {
  maintenance: 'maintenance',
  out_of_order: 'out_of_order',
  out_of_service: 'out_of_service',
  out_of_inventory: 'out_of_inventory',
  owner_block: 'owner_block',
  event_block: 'event_block',
  temporary_closure: 'temporary_closure'
};

exports.AssignmentStatus = exports.$Enums.AssignmentStatus = {
  preassigned: 'preassigned',
  assigned: 'assigned',
  checked_in_room: 'checked_in_room',
  moved: 'moved',
  released: 'released'
};

exports.InventoryBlockType = exports.$Enums.InventoryBlockType = {
  stop_sell: 'stop_sell',
  allotment_reduction: 'allotment_reduction',
  owner_block: 'owner_block',
  maintenance_block: 'maintenance_block',
  event_block: 'event_block',
  temporary_closure: 'temporary_closure'
};

exports.OverbookingMode = exports.$Enums.OverbookingMode = {
  none: 'none',
  fixed_buffer: 'fixed_buffer',
  percentage_buffer: 'percentage_buffer'
};

exports.ReservationStatus = exports.$Enums.ReservationStatus = {
  new: 'new',
  tentative: 'tentative',
  confirmed: 'confirmed',
  checked_in: 'checked_in',
  checked_out: 'checked_out',
  cancelled: 'cancelled',
  no_show: 'no_show'
};

exports.FolioStatus = exports.$Enums.FolioStatus = {
  open: 'open',
  settled: 'settled',
  void: 'void'
};

exports.PostingType = exports.$Enums.PostingType = {
  charge: 'charge',
  payment: 'payment',
  refund: 'refund',
  adjustment: 'adjustment'
};

exports.NightAuditRunStatus = exports.$Enums.NightAuditRunStatus = {
  pending: 'pending',
  precheck_pending: 'precheck_pending',
  precheck_done: 'precheck_done',
  posting_in_progress: 'posting_in_progress',
  posting_done: 'posting_done',
  validation_failed: 'validation_failed',
  reconciliation_pending: 'reconciliation_pending',
  completed: 'completed',
  failed: 'failed',
  rolled_back: 'rolled_back',
  locked: 'locked'
};

exports.ValidationSeverity = exports.$Enums.ValidationSeverity = {
  blocking: 'blocking',
  warning: 'warning',
  info: 'info'
};

exports.ValidationItemStatus = exports.$Enums.ValidationItemStatus = {
  open: 'open',
  acknowledged: 'acknowledged',
  overridden: 'overridden',
  auto_resolved: 'auto_resolved'
};

exports.ChannelCode = exports.$Enums.ChannelCode = {
  BOOKING_COM: 'BOOKING_COM',
  EXPEDIA: 'EXPEDIA',
  AGODA: 'AGODA',
  AIRBNB: 'AIRBNB',
  FAKE: 'FAKE',
  CUSTOM: 'CUSTOM'
};

exports.ChannelStatus = exports.$Enums.ChannelStatus = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
  ERROR: 'ERROR',
  SUSPENDED: 'SUSPENDED'
};

exports.SyncDirection = exports.$Enums.SyncDirection = {
  PUSH: 'PUSH',
  PULL: 'PULL'
};

exports.SyncJobStatus = exports.$Enums.SyncJobStatus = {
  PENDING: 'PENDING',
  PROCESSING: 'PROCESSING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED'
};

exports.RawPayloadStatus = exports.$Enums.RawPayloadStatus = {
  RECEIVED: 'RECEIVED',
  PROCESSING: 'PROCESSING',
  IMPORTED: 'IMPORTED',
  DUPLICATE: 'DUPLICATE',
  MISSING_MAPPING: 'MISSING_MAPPING',
  FAILED: 'FAILED'
};

exports.ChannelConflictType = exports.$Enums.ChannelConflictType = {
  UNMAPPED_ROOM_TYPE: 'UNMAPPED_ROOM_TYPE',
  UNMAPPED_RATE_PLAN: 'UNMAPPED_RATE_PLAN',
  OVERBOOKED_AFTER_INBOUND: 'OVERBOOKED_AFTER_INBOUND',
  MODIFICATION_CONFLICT: 'MODIFICATION_CONFLICT',
  CANCELLATION_AFTER_CHECKOUT: 'CANCELLATION_AFTER_CHECKOUT',
  STALE_UPDATE: 'STALE_UPDATE',
  DUPLICATE_RESERVATION: 'DUPLICATE_RESERVATION',
  PAYLOAD_VALIDATION: 'PAYLOAD_VALIDATION'
};

exports.ChannelConflictStatus = exports.$Enums.ChannelConflictStatus = {
  OPEN: 'OPEN',
  RESOLVED: 'RESOLVED',
  IGNORED: 'IGNORED',
  AUTO_RESOLVED: 'AUTO_RESOLVED'
};

exports.ChannelEventType = exports.$Enums.ChannelEventType = {
  RESERVATION_NEW: 'RESERVATION_NEW',
  RESERVATION_MODIFY: 'RESERVATION_MODIFY',
  RESERVATION_CANCEL: 'RESERVATION_CANCEL',
  WEBHOOK_RECEIVED: 'WEBHOOK_RECEIVED',
  POLL_FETCHED: 'POLL_FETCHED',
  INVENTORY_PUSH: 'INVENTORY_PUSH',
  RATE_PUSH: 'RATE_PUSH',
  RESTRICTION_PUSH: 'RESTRICTION_PUSH'
};

exports.HousekeepingTaskType = exports.$Enums.HousekeepingTaskType = {
  departure_clean: 'departure_clean',
  checkout_clean: 'checkout_clean',
  stayover_clean: 'stayover_clean',
  deep_clean: 'deep_clean',
  inspection: 'inspection',
  turndown: 'turndown',
  extra_amenity_request: 'extra_amenity_request',
  linen_refresh: 'linen_refresh',
  minibar_check: 'minibar_check',
  lost_found_followup: 'lost_found_followup',
  blocked_room_clean: 'blocked_room_clean',
  post_maintenance_clean: 'post_maintenance_clean',
  extra_bed_setup: 'extra_bed_setup',
  baby_cot_setup: 'baby_cot_setup',
  vip_amenity_placement: 'vip_amenity_placement',
  minibar_restock: 'minibar_restock',
  guest_request: 'guest_request',
  custom: 'custom'
};

exports.HousekeepingTaskStatus = exports.$Enums.HousekeepingTaskStatus = {
  pending: 'pending',
  assigned: 'assigned',
  in_progress: 'in_progress',
  completed: 'completed',
  inspected: 'inspected',
  inspection_failed: 'inspection_failed',
  cancelled: 'cancelled',
  skipped: 'skipped'
};

exports.HousekeepingTaskPriority = exports.$Enums.HousekeepingTaskPriority = {
  low: 'low',
  normal: 'normal',
  high: 'high',
  urgent: 'urgent'
};

exports.HousekeepingSourceTrigger = exports.$Enums.HousekeepingSourceTrigger = {
  checkout: 'checkout',
  room_move: 'room_move',
  night_audit: 'night_audit',
  maintenance_completion: 'maintenance_completion',
  block_release: 'block_release',
  guest_request: 'guest_request',
  manual: 'manual',
  system: 'system'
};

exports.MaintenanceCategory = exports.$Enums.MaintenanceCategory = {
  hvac: 'hvac',
  plumbing: 'plumbing',
  electrical: 'electrical',
  furniture: 'furniture',
  bathroom: 'bathroom',
  pest_control: 'pest_control',
  painting: 'painting',
  tv_internet: 'tv_internet',
  minibar_fridge: 'minibar_fridge',
  safety_security: 'safety_security',
  other: 'other'
};

exports.MaintenanceSeverity = exports.$Enums.MaintenanceSeverity = {
  low: 'low',
  medium: 'medium',
  high: 'high',
  critical: 'critical'
};

exports.MaintenanceTicketStatus = exports.$Enums.MaintenanceTicketStatus = {
  reported: 'reported',
  acknowledged: 'acknowledged',
  in_progress: 'in_progress',
  waiting_parts: 'waiting_parts',
  resolved: 'resolved',
  verified: 'verified',
  closed: 'closed',
  cancelled: 'cancelled'
};

exports.LostFoundStatus = exports.$Enums.LostFoundStatus = {
  found: 'found',
  stored: 'stored',
  claimed: 'claimed',
  disposed: 'disposed'
};

exports.NotificationChannel = exports.$Enums.NotificationChannel = {
  email: 'email',
  sms: 'sms'
};

exports.NotificationStatus = exports.$Enums.NotificationStatus = {
  queued: 'queued',
  sending: 'sending',
  sent: 'sent',
  failed: 'failed'
};

exports.SeasonalOverrideType = exports.$Enums.SeasonalOverrideType = {
  fixed: 'fixed',
  percentage: 'percentage',
  amount_adjustment: 'amount_adjustment'
};

exports.LosDiscountType = exports.$Enums.LosDiscountType = {
  fixed_nightly: 'fixed_nightly',
  percentage: 'percentage'
};

exports.PackageCalcMode = exports.$Enums.PackageCalcMode = {
  per_stay: 'per_stay',
  per_night: 'per_night',
  per_person: 'per_person',
  per_person_per_night: 'per_person_per_night'
};

exports.TaxCalcMode = exports.$Enums.TaxCalcMode = {
  percentage: 'percentage',
  fixed: 'fixed',
  compound: 'compound',
  tiered: 'tiered',
  per_night: 'per_night',
  per_person: 'per_person',
  per_stay: 'per_stay'
};

exports.TaxPricingMode = exports.$Enums.TaxPricingMode = {
  exclusive: 'exclusive',
  inclusive: 'inclusive'
};

exports.TaxRoundingMode = exports.$Enums.TaxRoundingMode = {
  per_line: 'per_line',
  on_total: 'on_total'
};

exports.Prisma.ModelName = {
  Organization: 'Organization',
  Property: 'Property',
  PropertySetting: 'PropertySetting',
  BusinessDateControl: 'BusinessDateControl',
  TaxConfiguration: 'TaxConfiguration',
  Currency: 'Currency',
  DocumentSequence: 'DocumentSequence',
  User: 'User',
  OrganizationUser: 'OrganizationUser',
  Role: 'Role',
  Permission: 'Permission',
  RolePermission: 'RolePermission',
  UserPropertyAccess: 'UserPropertyAccess',
  Session: 'Session',
  MfaSetting: 'MfaSetting',
  AuditLog: 'AuditLog',
  DomainEvent: 'DomainEvent',
  BackgroundJobLog: 'BackgroundJobLog',
  GuestProfile: 'GuestProfile',
  GuestContact: 'GuestContact',
  GuestDocument: 'GuestDocument',
  GuestPreference: 'GuestPreference',
  GuestNote: 'GuestNote',
  GuestBlacklist: 'GuestBlacklist',
  CompanyAccount: 'CompanyAccount',
  TravelAgent: 'TravelAgent',
  RoomType: 'RoomType',
  Room: 'Room',
  RoomBlock: 'RoomBlock',
  RoomAssignment: 'RoomAssignment',
  RoomMove: 'RoomMove',
  InventoryBlock: 'InventoryBlock',
  InventoryStrategy: 'InventoryStrategy',
  RatePlan: 'RatePlan',
  RatePlanRate: 'RatePlanRate',
  RateOverride: 'RateOverride',
  Restriction: 'Restriction',
  Reservation: 'Reservation',
  ReservationRoom: 'ReservationRoom',
  ReservationDailyRate: 'ReservationDailyRate',
  ReservationGuest: 'ReservationGuest',
  ReservationStatusHistory: 'ReservationStatusHistory',
  ReservationSourceMetadata: 'ReservationSourceMetadata',
  ReservationNote: 'ReservationNote',
  SpecialRequest: 'SpecialRequest',
  StayRecord: 'StayRecord',
  Folio: 'Folio',
  FolioWindow: 'FolioWindow',
  FolioPosting: 'FolioPosting',
  PaymentMethod: 'PaymentMethod',
  Payment: 'Payment',
  Refund: 'Refund',
  Invoice: 'Invoice',
  InvoiceLine: 'InvoiceLine',
  TaxLine: 'TaxLine',
  CashierShift: 'CashierShift',
  CashierEvent: 'CashierEvent',
  NightAuditRun: 'NightAuditRun',
  NightAuditRunWarning: 'NightAuditRunWarning',
  NightAuditValidationItem: 'NightAuditValidationItem',
  NightAuditPostingLink: 'NightAuditPostingLink',
  NightAuditStepLog: 'NightAuditStepLog',
  NightAuditStrategy: 'NightAuditStrategy',
  Channel: 'Channel',
  ChannelRoomMapping: 'ChannelRoomMapping',
  ChannelRatePlanMapping: 'ChannelRatePlanMapping',
  ChannelSyncLog: 'ChannelSyncLog',
  ChannelRawPayload: 'ChannelRawPayload',
  ChannelReservationLink: 'ChannelReservationLink',
  ChannelConflict: 'ChannelConflict',
  ChannelEvent: 'ChannelEvent',
  HousekeepingTask: 'HousekeepingTask',
  HousekeepingTaskComment: 'HousekeepingTaskComment',
  HousekeepingStrategy: 'HousekeepingStrategy',
  MaintenanceTicket: 'MaintenanceTicket',
  MaintenanceTicketComment: 'MaintenanceTicketComment',
  LostFoundItem: 'LostFoundItem',
  RoomStatusHistory: 'RoomStatusHistory',
  NotificationLog: 'NotificationLog',
  SeasonalOverride: 'SeasonalOverride',
  LosRule: 'LosRule',
  OccupancyRule: 'OccupancyRule',
  RatePackage: 'RatePackage',
  RateStrategy: 'RateStrategy',
  TaxRule: 'TaxRule',
  TaxBracket: 'TaxBracket',
  TaxStrategy: 'TaxStrategy',
  TaxExemption: 'TaxExemption'
};

/**
 * This is a stub Prisma Client that will error at runtime if called.
 */
class PrismaClient {
  constructor() {
    return new Proxy(this, {
      get(target, prop) {
        let message
        const runtime = getRuntime()
        if (runtime.isEdge) {
          message = `PrismaClient is not configured to run in ${runtime.prettyName}. In order to run Prisma Client on edge runtime, either:
- Use Prisma Accelerate: https://pris.ly/d/accelerate
- Use Driver Adapters: https://pris.ly/d/driver-adapters
`;
        } else {
          message = 'PrismaClient is unable to run in this browser environment, or has been bundled for the browser (running in `' + runtime.prettyName + '`).'
        }
        
        message += `
If this is unexpected, please open an issue: https://pris.ly/prisma-prisma-bug-report`

        throw new Error(message)
      }
    })
  }
}

exports.PrismaClient = PrismaClient

Object.assign(exports, Prisma)
