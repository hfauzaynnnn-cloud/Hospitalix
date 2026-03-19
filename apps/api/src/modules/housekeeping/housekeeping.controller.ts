import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { HousekeepingService } from './housekeeping.service';
import { MaintenanceService } from './maintenance.service';
import { LostFoundService } from './lost-found.service';
import { RoomReadinessService } from './room-readiness.service';
import { HousekeepingPlanningService } from './housekeeping-planning.service';
import { CreateHousekeepingTaskDto } from './dto/create-housekeeping-task.dto';
import { AssignTaskDto } from './dto/assign-task.dto';
import {
  StartTaskDto,
  CompleteTaskDto,
  InspectTaskDto,
} from './dto/update-housekeeping-task.dto';
import { OverrideRoomReadinessDto, UpdateRoomStatusDto } from './dto/room-readiness.dto';
import {
  CreateMaintenanceTicketDto,
  UpdateMaintenanceTicketDto,
  AcknowledgeTicketDto,
  StartTicketDto,
  ResolveTicketDto,
  VerifyTicketDto,
  CloseTicketDto,
} from './dto/maintenance-ticket.dto';
import { CreateLostFoundItemDto, UpdateLostFoundItemDto, ClaimLostFoundItemDto } from './dto/lost-found.dto';
import { UpdateHousekeepingStrategyDto } from './dto/housekeeping-strategy.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import {
  PermissionsGuard,
  RequiresPermissions,
} from '../../common/guards/permissions.guard';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

// =====================================================================
// HOUSEKEEPING CONTROLLER
// =====================================================================

@ApiTags('housekeeping')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('housekeeping')
export class HousekeepingController {
  constructor(
    private readonly housekeeping: HousekeepingService,
    private readonly planning: HousekeepingPlanningService,
    private readonly roomReadiness: RoomReadinessService,
  ) {}

  // ── Tasks ────────────────────────────────────────────

  @Post('tasks')
  @RequiresPermissions('housekeeping.manage')
  async createTask(
    @Body() dto: CreateHousekeepingTaskDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.housekeeping.createTask({ dto, propertyId: tenant.propertyId, actorUserId: user.id });
  }

  @Get('tasks')
  @RequiresPermissions('housekeeping.view')
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'assigneeUserId', required: false })
  @ApiQuery({ name: 'date', required: false })
  @ApiQuery({ name: 'roomId', required: false })
  @ApiQuery({ name: 'floor', required: false })
  @ApiQuery({ name: 'taskType', required: false })
  @ApiQuery({ name: 'priority', required: false })
  async listTasks(
    @CurrentTenant() tenant: { propertyId: string },
    @Query('status') status?: string,
    @Query('assigneeUserId') assigneeUserId?: string,
    @Query('date') date?: string,
    @Query('roomId') roomId?: string,
    @Query('floor') floor?: string,
    @Query('taskType') taskType?: string,
    @Query('priority') priority?: string,
  ) {
    return this.housekeeping.listTasks({
      propertyId: tenant.propertyId,
      status, assigneeUserId, date, roomId, floor, taskType, priority,
    });
  }

  @Get('tasks/:id')
  @RequiresPermissions('housekeeping.view')
  async getTask(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.housekeeping.getTask(id, tenant.propertyId);
  }

  @Patch('tasks/:id/assign')
  @RequiresPermissions('housekeeping.manage')
  async assignTask(
    @Param('id') id: string,
    @Body() dto: AssignTaskDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.housekeeping.assignTask({
      taskId: id, propertyId: tenant.propertyId,
      assigneeUserId: dto.assigneeUserId, actorUserId: user.id,
    });
  }

  @Patch('tasks/:id/unassign')
  @RequiresPermissions('housekeeping.manage')
  async unassignTask(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.housekeeping.unassignTask({ taskId: id, propertyId: tenant.propertyId, actorUserId: user.id });
  }

  @Patch('tasks/:id/start')
  @RequiresPermissions('housekeeping.manage')
  async startTask(
    @Param('id') id: string,
    @Body() dto: StartTaskDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.housekeeping.startTask({
      taskId: id, propertyId: tenant.propertyId, actorUserId: user.id, notes: dto.notes,
    });
  }

  @Patch('tasks/:id/complete')
  @RequiresPermissions('housekeeping.manage')
  async completeTask(
    @Param('id') id: string,
    @Body() dto: CompleteTaskDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.housekeeping.completeTask({
      taskId: id, propertyId: tenant.propertyId, actorUserId: user.id, notes: dto.notes,
    });
  }

  @Patch('tasks/:id/inspect')
  @RequiresPermissions('housekeeping.inspect')
  async inspectTask(
    @Param('id') id: string,
    @Body() dto: InspectTaskDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.housekeeping.inspectTask({
      taskId: id, propertyId: tenant.propertyId, actorUserId: user.id,
      passed: dto.passed, inspectionNotes: dto.inspectionNotes,
    });
  }

  // ── Room Readiness ───────────────────────────────────

  @Get('rooms/readiness')
  @RequiresPermissions('housekeeping.view')
  async getAllRoomReadiness(@CurrentTenant() tenant: { propertyId: string }) {
    return this.roomReadiness.resolveAllRoomReadiness(tenant.propertyId);
  }

  @Get('rooms/:roomId/readiness')
  @RequiresPermissions('housekeeping.view')
  async getRoomReadiness(
    @Param('roomId') roomId: string,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.roomReadiness.resolveRoomReadiness(roomId, tenant.propertyId);
  }

  @Get('rooms/:roomId/checkin-eligible')
  @RequiresPermissions('housekeeping.view')
  async checkCheckinEligible(
    @Param('roomId') roomId: string,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.roomReadiness.isCheckinEligible(roomId, tenant.propertyId);
  }

  @Patch('rooms/:roomId/status')
  @RequiresPermissions('housekeeping.manage')
  async updateRoomStatus(
    @Param('roomId') roomId: string,
    @Body() dto: UpdateRoomStatusDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.roomReadiness.updateRoomStatus({
      roomId, propertyId: tenant.propertyId, newStatus: dto.status, actorUserId: user.id,
    });
  }

  @Patch('rooms/:roomId/readiness-override')
  @RequiresPermissions('room_readiness.override')
  async overrideRoomReadiness(
    @Param('roomId') roomId: string,
    @Body() dto: OverrideRoomReadinessDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.roomReadiness.overrideRoomReadiness({
      roomId, propertyId: tenant.propertyId,
      newStatus: dto.newStatus, reason: dto.reason, actorUserId: user.id,
    });
  }

  // ── Planning Board ───────────────────────────────────

  @Get('planning-board')
  @RequiresPermissions('housekeeping.view')
  @ApiQuery({ name: 'date', required: false })
  @ApiQuery({ name: 'floor', required: false })
  @ApiQuery({ name: 'zone', required: false })
  @ApiQuery({ name: 'wing', required: false })
  @ApiQuery({ name: 'assigneeUserId', required: false })
  async planningBoard(
    @CurrentTenant() tenant: { propertyId: string },
    @Query('date') date?: string,
    @Query('floor') floor?: string,
    @Query('zone') zone?: string,
    @Query('wing') wing?: string,
    @Query('assigneeUserId') assigneeUserId?: string,
  ) {
    return this.planning.getPlanningBoard({
      propertyId: tenant.propertyId, date, floor, zone, wing, assigneeUserId,
    });
  }

  @Get('daily-classification')
  @RequiresPermissions('housekeeping.view')
  @ApiQuery({ name: 'date', required: false })
  async dailyClassification(
    @CurrentTenant() tenant: { propertyId: string },
    @Query('date') date?: string,
  ) {
    return this.planning.getDailyClassification({ propertyId: tenant.propertyId, date });
  }

  @Get('staff-workload')
  @RequiresPermissions('housekeeping.view')
  @ApiQuery({ name: 'date', required: false })
  async staffWorkload(
    @CurrentTenant() tenant: { propertyId: string },
    @Query('date') date?: string,
  ) {
    return this.planning.getStaffWorkload({ propertyId: tenant.propertyId, date });
  }

  // ── Dashboard ────────────────────────────────────────

  @Get('dashboard')
  @RequiresPermissions('housekeeping.view')
  async dashboard(@CurrentTenant() tenant: { propertyId: string }) {
    return this.housekeeping.getDashboard(tenant.propertyId);
  }

  // ── Strategy ─────────────────────────────────────────

  @Get('strategy')
  @RequiresPermissions('housekeeping.view')
  async getStrategy(@CurrentTenant() tenant: { propertyId: string }) {
    return this.housekeeping.getStrategy(tenant.propertyId);
  }

  @Put('strategy')
  @RequiresPermissions('housekeeping.manage')
  async updateStrategy(
    @Body() dto: UpdateHousekeepingStrategyDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.housekeeping.updateStrategy({ propertyId: tenant.propertyId, dto, actorUserId: user.id });
  }
}

// =====================================================================
// MAINTENANCE CONTROLLER
// =====================================================================

@ApiTags('maintenance')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('maintenance')
export class MaintenanceController {
  constructor(private readonly maintenance: MaintenanceService) {}

  @Post('tickets')
  @RequiresPermissions('maintenance.manage')
  async createTicket(
    @Body() dto: CreateMaintenanceTicketDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.maintenance.createTicket({ dto, propertyId: tenant.propertyId, actorUserId: user.id });
  }

  @Get('tickets')
  @RequiresPermissions('maintenance.view')
  @ApiQuery({ name: 'roomId', required: false })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'category', required: false })
  @ApiQuery({ name: 'severity', required: false })
  @ApiQuery({ name: 'assignedToUserId', required: false })
  async listTickets(
    @CurrentTenant() tenant: { propertyId: string },
    @Query('roomId') roomId?: string,
    @Query('status') status?: string,
    @Query('category') category?: string,
    @Query('severity') severity?: string,
    @Query('assignedToUserId') assignedToUserId?: string,
  ) {
    return this.maintenance.listTickets({
      propertyId: tenant.propertyId, roomId, status, category, severity, assignedToUserId,
    });
  }

  @Get('tickets/:id')
  @RequiresPermissions('maintenance.view')
  async getTicket(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.maintenance.getTicket(id, tenant.propertyId);
  }

  @Put('tickets/:id')
  @RequiresPermissions('maintenance.manage')
  async updateTicket(
    @Param('id') id: string,
    @Body() dto: UpdateMaintenanceTicketDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.maintenance.updateTicket({ ticketId: id, dto, propertyId: tenant.propertyId, actorUserId: user.id });
  }

  @Patch('tickets/:id/acknowledge')
  @RequiresPermissions('maintenance.manage')
  async acknowledgeTicket(
    @Param('id') id: string,
    @Body() dto: AcknowledgeTicketDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.maintenance.acknowledgeTicket({
      ticketId: id, propertyId: tenant.propertyId, actorUserId: user.id, notes: dto.notes,
    });
  }

  @Patch('tickets/:id/start')
  @RequiresPermissions('maintenance.manage')
  async startTicket(
    @Param('id') id: string,
    @Body() dto: StartTicketDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.maintenance.startTicket({
      ticketId: id, propertyId: tenant.propertyId, actorUserId: user.id, notes: dto.notes,
    });
  }

  @Patch('tickets/:id/resolve')
  @RequiresPermissions('maintenance.manage')
  async resolveTicket(
    @Param('id') id: string,
    @Body() dto: ResolveTicketDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.maintenance.resolveTicket({
      ticketId: id, propertyId: tenant.propertyId, actorUserId: user.id,
      resolutionNotes: dto.resolutionNotes, actualDowntimeHrs: dto.actualDowntimeHrs,
    });
  }

  @Patch('tickets/:id/verify')
  @RequiresPermissions('maintenance.verify')
  async verifyTicket(
    @Param('id') id: string,
    @Body() dto: VerifyTicketDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.maintenance.verifyTicket({
      ticketId: id, propertyId: tenant.propertyId, actorUserId: user.id, notes: dto.notes,
    });
  }

  @Patch('tickets/:id/close')
  @RequiresPermissions('maintenance.manage')
  async closeTicket(
    @Param('id') id: string,
    @Body() dto: CloseTicketDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.maintenance.closeTicket({
      ticketId: id, propertyId: tenant.propertyId, actorUserId: user.id, notes: dto.notes,
    });
  }

  @Patch('tickets/:id/cancel')
  @RequiresPermissions('maintenance.manage')
  async cancelTicket(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.maintenance.cancelTicket({ ticketId: id, propertyId: tenant.propertyId, actorUserId: user.id });
  }
}

// =====================================================================
// LOST & FOUND CONTROLLER
// =====================================================================

@ApiTags('lost-found')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('lost-found')
export class LostFoundController {
  constructor(private readonly lostFound: LostFoundService) {}

  @Post('items')
  @RequiresPermissions('lost_found.manage')
  async createItem(
    @Body() dto: CreateLostFoundItemDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.lostFound.createItem({ dto, propertyId: tenant.propertyId, actorUserId: user.id });
  }

  @Get('items')
  @RequiresPermissions('lost_found.manage')
  @ApiQuery({ name: 'roomId', required: false })
  @ApiQuery({ name: 'status', required: false })
  async listItems(
    @CurrentTenant() tenant: { propertyId: string },
    @Query('roomId') roomId?: string,
    @Query('status') status?: string,
  ) {
    return this.lostFound.listItems({ propertyId: tenant.propertyId, roomId, status });
  }

  @Get('items/:id')
  @RequiresPermissions('lost_found.manage')
  async getItem(
    @Param('id') id: string,
    @CurrentTenant() tenant: { propertyId: string },
  ) {
    return this.lostFound.getItem(id, tenant.propertyId);
  }

  @Put('items/:id')
  @RequiresPermissions('lost_found.manage')
  async updateItem(
    @Param('id') id: string,
    @Body() dto: UpdateLostFoundItemDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.lostFound.updateItem({ itemId: id, dto, propertyId: tenant.propertyId, actorUserId: user.id });
  }

  @Patch('items/:id/claim')
  @RequiresPermissions('lost_found.manage')
  async claimItem(
    @Param('id') id: string,
    @Body() dto: ClaimLostFoundItemDto,
    @CurrentTenant() tenant: { propertyId: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.lostFound.claimItem({
      itemId: id, propertyId: tenant.propertyId, actorUserId: user.id,
      claimedByName: dto.claimedByName, claimNotes: dto.claimNotes,
    });
  }
}
