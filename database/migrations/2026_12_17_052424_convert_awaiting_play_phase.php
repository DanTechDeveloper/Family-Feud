<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        DB::table('game_sessions')
            ->where('status', 'in_progress')
            ->where('phase', 'awaiting_play')
            ->update(['phase' => 'awaiting_reveal']);
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        DB::table('game_sessions')
            ->where('status', 'in_progress')
            ->where('phase', 'awaiting_reveal')
            ->update(['phase' => 'awaiting_play']);
    }
};
