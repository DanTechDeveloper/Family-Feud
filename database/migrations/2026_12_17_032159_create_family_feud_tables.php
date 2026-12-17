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
        // Retire the old room-code/player tables. Their data is backed up before migration.
        Schema::dropIfExists('room_signals');
        Schema::dropIfExists('rooms');

        Schema::create('teams', function (Blueprint $table) {
            $table->id();
            $table->string('name', 100);
            $table->timestamps();
        });

        Schema::create('surveys', function (Blueprint $table) {
            $table->id();
            $table->string('title', 150);
            $table->timestamps();
        });

        Schema::create('questions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('survey_id')->constrained()->cascadeOnDelete();
            $table->string('text', 255);
            $table->unsignedSmallInteger('position')->default(1);
            $table->timestamps();

            $table->index(['survey_id', 'position']);
        });

        Schema::create('answers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('question_id')->constrained()->cascadeOnDelete();
            $table->string('text', 150);
            $table->unsignedSmallInteger('points');
            $table->unsignedSmallInteger('position');
            $table->timestamps();

            $table->unique(['question_id', 'position']);
        });

        Schema::create('game_sessions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('survey_id')->nullable()->constrained()->nullOnDelete();
            $table->string('survey_title', 150);
            $table->string('status', 24)->default('pending');
            $table->unsignedSmallInteger('current_question_index')->nullable();
            $table->string('phase', 24)->nullable();
            $table->unsignedBigInteger('controlling_team_id')->nullable();
            $table->unsignedBigInteger('steal_team_id')->nullable();
            $table->unsignedInteger('bank')->default(0);
            $table->unsignedTinyInteger('strikes')->default(0);
            $table->unsignedBigInteger('last_award_team_id')->nullable();
            $table->unsignedInteger('last_award_amount')->default(0);
            $table->string('last_award_reason', 24)->nullable();
            $table->unsignedInteger('version')->default(1);
            $table->timestamp('started_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();

            $table->index(['status', 'created_at']);
        });

        Schema::create('game_session_teams', function (Blueprint $table) {
            $table->id();
            $table->foreignId('game_session_id')->constrained()->cascadeOnDelete();
            $table->foreignId('team_id')->nullable()->constrained()->nullOnDelete();
            $table->string('name', 100);
            $table->unsignedInteger('score')->default(0);
            $table->unsignedTinyInteger('position');
            $table->timestamps();

            $table->unique(['game_session_id', 'position']);
        });

        Schema::create('game_questions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('game_session_id')->constrained()->cascadeOnDelete();
            $table->string('text', 255);
            $table->unsignedSmallInteger('position');
            $table->timestamps();

            $table->unique(['game_session_id', 'position']);
        });

        Schema::create('game_answers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('game_question_id')->constrained()->cascadeOnDelete();
            $table->string('text', 150);
            $table->unsignedSmallInteger('points');
            $table->unsignedSmallInteger('position');
            $table->timestamp('revealed_at')->nullable();
            $table->timestamps();

            $table->unique(['game_question_id', 'position']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('game_answers');
        Schema::dropIfExists('game_questions');
        Schema::dropIfExists('game_session_teams');
        Schema::dropIfExists('game_sessions');
        Schema::dropIfExists('answers');
        Schema::dropIfExists('questions');
        Schema::dropIfExists('surveys');
        Schema::dropIfExists('teams');
    }
};
