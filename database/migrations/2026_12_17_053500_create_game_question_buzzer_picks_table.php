<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        if (! Schema::hasTable('game_question_buzzer_picks')) {
            Schema::create('game_question_buzzer_picks', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('game_question_id')->constrained()->cascadeOnDelete();
                $table->foreignId('game_session_team_id')->constrained('game_session_teams')->cascadeOnDelete();
                $table->string('member_name', 100);
                $table->timestamps();

                $table->unique(['game_question_id', 'game_session_team_id'], 'game_question_buzzer_team_unique');
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('game_question_buzzer_picks');
    }
};
